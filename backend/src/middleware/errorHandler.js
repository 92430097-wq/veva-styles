/**
 * Central error handling.
 * Every error thrown in a route ends up here and becomes a JSON response
 * with a proper HTTP status code: { "error": "message", "details": [...] }
 */
import ApiError from '../utils/ApiError.js';
import config from '../config/env.js';

/** 404 for routes that do not exist. */
export const notFound = (req, res, next) => {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
};

/** Translate known PostgreSQL error codes into friendly API errors. */
const fromPostgresError = (err) => {
  switch (err.code) {
    case '23505': // unique_violation
      if (err.constraint === 'users_email_key') {
        return ApiError.conflict('An account with this email already exists.');
      }
      if (err.constraint === 'categories_name_key') {
        return ApiError.conflict('A category with this name already exists (check the Archived list too).');
      }
      return ApiError.conflict('This record already exists.');
    case 'P0001': // raised by the no-delete triggers (migration 002)
      return ApiError.conflict('Records cannot be deleted. Archive them instead.');
    case '23503': // foreign_key_violation
      return ApiError.badRequest('A referenced record does not exist (for example an invalid category).');
    case '23514': // check_violation
      return ApiError.badRequest('A value is outside the allowed range.');
    case '23502': // not_null_violation
      return ApiError.badRequest(`Missing required field: ${err.column}.`);
    case '22P02': // invalid_text_representation (e.g. "abc" for an integer)
      return ApiError.badRequest('Invalid input format.');
    default:
      return null;
  }
};

// Express recognises error handlers by their 4 arguments, so `next` must stay.
// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
  let error = err;

  if (!(error instanceof ApiError)) {
    // Malformed JSON body sent by the client
    if (err.type === 'entity.parse.failed') {
      error = ApiError.badRequest('Request body contains invalid JSON.');
    } else {
      error = fromPostgresError(err) || new ApiError(500, 'Something went wrong on the server.');
    }
  }

  // Log unexpected errors in full; expected ones (4xx) are already logged by morgan.
  if (error.statusCode >= 500) {
    console.error('[error]', err);
  }

  const body = { error: error.message };
  if (error.details) body.details = error.details;
  if (config.nodeEnv === 'development' && error.statusCode >= 500) body.stack = err.stack;

  res.status(error.statusCode).json(body);
};

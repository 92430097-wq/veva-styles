/**
 * Validation rules for orders.
 */
import { body, query } from 'express-validator';
import { idParam } from './commonValidators.js';

export const ORDER_STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];

/**
 * POST /api/orders
 * Only product ids, quantities and sizes are accepted from the client.
 * Prices are NEVER taken from the request; the server reads them from the database.
 */
export const createOrderRules = [
  body('items')
    .isArray({ min: 1, max: 50 }).withMessage('Your order must contain between 1 and 50 items.'),
  body('items.*.product_id')
    .isInt({ min: 1 }).withMessage('Each item needs a valid product id.')
    .toInt(),
  body('items.*.quantity')
    .isInt({ min: 1, max: 100 }).withMessage('Quantity must be a whole number greater than 0.')
    .toInt(),
  body('items.*.size')
    .optional({ values: 'falsy' })
    .isString().trim()
    .isLength({ max: 20 }).withMessage('Invalid size.'),
  body('shipping_address')
    .trim()
    .notEmpty().withMessage('Shipping address is required.')
    .isLength({ min: 5, max: 500 }).withMessage('Shipping address must be between 5 and 500 characters.'),
  body('phone')
    .trim()
    .notEmpty().withMessage('Phone number is required.')
    .matches(/^\+?[0-9\s-]{7,20}$/).withMessage('Please enter a valid phone number.'),
  // One random id per checkout attempt, so a retry can never create a second order.
  body('client_request_id')
    .optional({ values: 'falsy' })
    .isUUID().withMessage('Invalid checkout id.'),
];

export const listOrdersRules = [
  query('status').optional({ values: 'falsy' }).isIn(ORDER_STATUSES).withMessage('Invalid status filter.'),
  query('archived').optional().isIn(['active', 'archived', 'all']).withMessage('Invalid archived filter.'),
];

export const updateStatusRules = [
  idParam(),
  body('status')
    .isIn(ORDER_STATUSES).withMessage(`Status must be one of: ${ORDER_STATUSES.join(', ')}.`),
];

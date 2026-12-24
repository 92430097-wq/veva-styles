/**
 * Validation rules for products and categories.
 */
import { body, query } from 'express-validator';
import { idParam } from './commonValidators.js';

export const ARCHIVE_FILTERS = ['active', 'archived', 'all'];

export const SORT_OPTIONS = ['newest', 'oldest', 'price_asc', 'price_desc', 'name'];

/** GET /api/products?search=&category=&sort=&page=&limit= */
export const listProductsRules = [
  query('search').optional().trim().isLength({ max: 100 }).withMessage('Search text is too long.'),
  query('category').optional({ values: 'falsy' }).isInt({ min: 1 }).withMessage('Category must be a valid id.').toInt(),
  query('sort').optional().isIn(SORT_OPTIONS).withMessage(`Sort must be one of: ${SORT_OPTIONS.join(', ')}.`),
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be 1 or more.').toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.').toInt(),
  query('inStock').optional().isBoolean().withMessage('inStock must be true or false.').toBoolean(),
  query('archived').optional().isIn(ARCHIVE_FILTERS).withMessage(`archived must be one of: ${ARCHIVE_FILTERS.join(', ')}.`),
];

/** Body rules shared by POST (create) and PUT (full update). */
export const productBodyRules = [
  body('name')
    .trim()
    .notEmpty().withMessage('Product name is required.')
    .isLength({ max: 150 }).withMessage('Product name must be at most 150 characters.'),
  body('description').optional({ values: 'null' }).trim().isLength({ max: 2000 }).withMessage('Description is too long.'),
  body('price')
    .notEmpty().withMessage('Price is required.')
    .isFloat({ min: 0 }).withMessage('Price must be a number greater than or equal to 0.')
    .toFloat(),
  body('stock')
    .notEmpty().withMessage('Stock is required.')
    .isInt({ min: 0 }).withMessage('Stock must be a whole number greater than or equal to 0.')
    .toInt(),
  body('image_url')
    .optional({ values: 'falsy' })
    .trim()
    .isURL({ protocols: ['http', 'https'], require_protocol: true })
    .withMessage('Image URL must be a valid http(s) link.'),
  body('sizes')
    .optional({ values: 'null' })
    .trim()
    .matches(/^[\w\s.,/-]*$/).withMessage('Sizes must be a comma separated list, e.g. S,M,L.'),
  body('category_id')
    .optional({ values: 'falsy' })
    .isInt({ min: 1 }).withMessage('Category must be a valid id.')
    .toInt(),
];

export const createProductRules = productBodyRules;
export const updateProductRules = [idParam(), ...productBodyRules];

export const categoryBodyRules = [
  body('name')
    .trim()
    .notEmpty().withMessage('Category name is required.')
    .isLength({ max: 100 }).withMessage('Category name must be at most 100 characters.'),
  body('description').optional({ values: 'null' }).trim().isLength({ max: 1000 }).withMessage('Description is too long.'),
];

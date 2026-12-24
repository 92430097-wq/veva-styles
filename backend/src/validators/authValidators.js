/**
 * express-validator rule sets for authentication and user profiles.
 */
import { body } from 'express-validator';

const nameRule = () =>
  body('name')
    .trim()
    .notEmpty().withMessage('Name is required.')
    .isLength({ min: 2, max: 100 }).withMessage('Name must be between 2 and 100 characters.');

const emailRule = () =>
  body('email')
    .trim()
    .notEmpty().withMessage('Email is required.')
    .isEmail().withMessage('Please enter a valid email address.')
    .normalizeEmail({ gmail_remove_dots: false });

const phoneRule = () =>
  body('phone')
    .optional({ values: 'falsy' })
    .trim()
    .matches(/^\+?[0-9\s-]{7,20}$/).withMessage('Please enter a valid phone number.');

export const signupRules = [
  nameRule(),
  emailRule(),
  body('password')
    .isLength({ min: 6 }).withMessage('Password must be at least 6 characters long.'),
  phoneRule(),
];

export const forgotPasswordRules = [emailRule()];

export const resetPasswordRules = [
  body('token')
    .isString().withMessage('The reset link is incomplete. Please open the link from the e-mail again.')
    .matches(/^[A-Za-z0-9_-]{43}$/).withMessage('The reset link is incomplete. Please open the link from the e-mail again.'),
  body('password')
    .isLength({ min: 6 }).withMessage('Password must be at least 6 characters long.')
    .isLength({ max: 200 }).withMessage('Password is too long.'),
];

export const loginRules = [
  emailRule(),
  body('password').notEmpty().withMessage('Password is required.'),
];

/** Profile update: every field is optional, but if present it must be valid. */
export const updateProfileRules = [
  nameRule().optional(),
  emailRule().optional(),
  phoneRule(),
  body('password')
    .optional({ values: 'falsy' })
    .isLength({ min: 6 }).withMessage('New password must be at least 6 characters long.'),
  body('currentPassword')
    .if(body('password').notEmpty())
    .notEmpty().withMessage('Please enter your current password to set a new one.'),
];

export const changeRoleRules = [
  body('role')
    .isIn(['customer', 'admin']).withMessage("Role must be either 'customer' or 'admin'."),
];

import { Router } from 'express';
import { signup, login, me, forgotPassword, resetPassword } from '../controllers/authController.js';
import { authenticate } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { rateLimit } from '../middleware/rateLimit.js';
import {
  signupRules,
  loginRules,
  forgotPasswordRules,
  resetPasswordRules,
} from '../validators/authValidators.js';

const router = Router();

// Per IP: 5 reset e-mails and 10 reset attempts per 15 minutes.
const forgotLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 5 });
const resetLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 10 });

router.post('/signup', signupRules, validate, signup); // public
router.post('/login', loginRules, validate, login);    // public
router.get('/me', authenticate, me);                   // logged-in users
router.post('/forgot-password', forgotLimit, forgotPasswordRules, validate, forgotPassword); // public
router.post('/reset-password', resetLimit, resetPasswordRules, validate, resetPassword);     // public

export default router;

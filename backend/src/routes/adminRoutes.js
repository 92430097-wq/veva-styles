import { Router } from 'express';
import { getStats } from '../controllers/adminController.js';
import { listEmails, resendEmailById } from '../controllers/emailLogController.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

// Every route in this file is admin only.
router.use(authenticate, authorize('admin'));

router.get('/stats', getStats);
router.get('/emails', listEmails);
router.post('/emails/:id/resend', resendEmailById);

export default router;

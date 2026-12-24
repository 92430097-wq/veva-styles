import { Router } from 'express';
import {
  updateMyProfile,
  listUsers,
  getUser,
  changeUserRole,
  archiveUser,
  restoreUser,
} from '../controllers/userController.js';
import { authenticate, authorize } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { idParam } from '../validators/commonValidators.js';
import { updateProfileRules, changeRoleRules } from '../validators/authValidators.js';

const router = Router();

router.use(authenticate);

// Own profile (any logged-in user). Viewing it is GET /api/auth/me.
router.put('/me', updateProfileRules, validate, updateMyProfile);

// Admin only
router.get('/', authorize('admin'), listUsers);
router.get('/:id', authorize('admin'), idParam(), validate, getUser);
router.patch('/:id/role', authorize('admin'), idParam(), changeRoleRules, validate, changeUserRole);
router.patch('/:id/archive', authorize('admin'), idParam(), validate, archiveUser);
router.patch('/:id/restore', authorize('admin'), idParam(), validate, restoreUser);
router.delete('/:id', authorize('admin'), idParam(), validate, archiveUser); // archives, never deletes

export default router;

import { Router } from 'express';
import {
  listCategories,
  getCategory,
  createCategory,
  updateCategory,
  archiveCategory,
  restoreCategory,
} from '../controllers/categoryController.js';
import { authenticate, authorize, optionalAuthenticate } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { idParam } from '../validators/commonValidators.js';
import { categoryBodyRules } from '../validators/productValidators.js';

const router = Router();
const adminOnly = [authenticate, authorize('admin')];

// Public
router.get('/', optionalAuthenticate, listCategories);
router.get('/:id', idParam(), validate, getCategory);

// Admin only
router.post('/', adminOnly, categoryBodyRules, validate, createCategory);
router.put('/:id', adminOnly, idParam(), categoryBodyRules, validate, updateCategory);
router.patch('/:id/archive', adminOnly, idParam(), validate, archiveCategory);
router.patch('/:id/restore', adminOnly, idParam(), validate, restoreCategory);
router.delete('/:id', adminOnly, idParam(), validate, archiveCategory); // archives, never deletes

export default router;

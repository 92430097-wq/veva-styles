import { Router } from 'express';
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  archiveProduct,
  restoreProduct,
} from '../controllers/productController.js';
import { authenticate, authorize, optionalAuthenticate } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { idParam } from '../validators/commonValidators.js';
import {
  listProductsRules,
  createProductRules,
  updateProductRules,
} from '../validators/productValidators.js';

const router = Router();
const adminOnly = [authenticate, authorize('admin')];

// Public
router.get('/', optionalAuthenticate, listProductsRules, validate, listProducts);
router.get('/:id', idParam(), validate, getProduct);

// Admin only
router.post('/', adminOnly, createProductRules, validate, createProduct);
router.put('/:id', adminOnly, updateProductRules, validate, updateProduct);
router.patch('/:id/archive', adminOnly, idParam(), validate, archiveProduct);
router.patch('/:id/restore', adminOnly, idParam(), validate, restoreProduct);
router.delete('/:id', adminOnly, idParam(), validate, archiveProduct); // archives, never deletes

export default router;

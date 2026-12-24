import { Router } from 'express';
import {
  createOrder,
  listMyOrders,
  getOrder,
  cancelMyOrder,
  listAllOrders,
  updateOrderStatus,
  archiveOrder,
  restoreOrder,
} from '../controllers/orderController.js';
import { authenticate, authorize } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { idParam } from '../validators/commonValidators.js';
import {
  createOrderRules,
  listOrdersRules,
  updateStatusRules,
} from '../validators/orderValidators.js';

const router = Router();

// Every order route needs a logged-in user.
router.use(authenticate);

// Logged-in users (their own orders only)
router.post('/', createOrderRules, validate, createOrder);
router.get('/my', listMyOrders);
router.patch('/:id/cancel', idParam(), validate, cancelMyOrder);

// Admin only
router.get('/', authorize('admin'), listOrdersRules, validate, listAllOrders);
router.patch('/:id/status', authorize('admin'), updateStatusRules, validate, updateOrderStatus);
router.patch('/:id/archive', authorize('admin'), idParam(), validate, archiveOrder);
router.patch('/:id/restore', authorize('admin'), idParam(), validate, restoreOrder);

// Owner or admin (checked inside the controller)
router.get('/:id', idParam(), validate, getOrder);

export default router;

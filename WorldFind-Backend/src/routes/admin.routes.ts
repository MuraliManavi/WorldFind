import { Router, Response, NextFunction } from 'express';
import { AdminController } from '../controllers/admin.controller';
import { requireFirebaseAuth, AuthenticatedRequest } from '../middleware/auth.middleware';
import { UnauthorizedError } from '../utils/errors';
import { env } from '../config/env';

const router = Router();

function requireAdminAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const adminKey = req.headers['x-admin-key'];
  const expectedKey = env.ADMIN_API_KEY || process.env.ADMIN_API_KEY || 'worldfind_admin_secret_key';

  if (adminKey && adminKey === expectedKey) {
    return next();
  }

  const userEmail = req.user?.email || '';
  const adminEmails = (env.ADMIN_EMAILS || process.env.ADMIN_EMAILS || 'murali@gmail.com,dev@worldfind.com')
    .split(',')
    .map((e) => e.trim().toLowerCase());

  if (env.NODE_ENV !== 'production' || adminEmails.includes(userEmail.toLowerCase())) {
    return next();
  }

  throw new UnauthorizedError('Administrative access restricted. Valid x-admin-key header or authorized admin email required.');
}

router.get('/admin/stats', requireFirebaseAuth, requireAdminAuth, AdminController.getStats);
router.get('/admin/orders', requireFirebaseAuth, requireAdminAuth, AdminController.getOrders);
router.patch('/admin/orders/:id/status', requireFirebaseAuth, requireAdminAuth, AdminController.updateOrderStatus);
router.get('/admin/users', requireFirebaseAuth, requireAdminAuth, AdminController.getUsers);
router.delete('/admin/users/:id', requireFirebaseAuth, requireAdminAuth, AdminController.deleteUser);
router.get('/admin/products', requireFirebaseAuth, requireAdminAuth, AdminController.getProducts);
router.post('/admin/products', requireFirebaseAuth, requireAdminAuth, AdminController.addProduct);
router.patch('/admin/products/:id', requireFirebaseAuth, requireAdminAuth, AdminController.updateProduct);
router.delete('/admin/products/:id', requireFirebaseAuth, requireAdminAuth, AdminController.deleteProduct);
router.get('/admin/logs', requireFirebaseAuth, requireAdminAuth, AdminController.getLogs);

export default router;

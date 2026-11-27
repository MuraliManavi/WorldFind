import { Router } from 'express';
import { NotificationController } from '../controllers/notification.controller';
import { requireFirebaseAuth } from '../middleware/auth.middleware';

const router = Router();

router.get('/notifications', requireFirebaseAuth, NotificationController.getNotifications);
router.patch('/notifications/:id/read', requireFirebaseAuth, NotificationController.markAsRead);
router.patch('/notifications/read-all', requireFirebaseAuth, NotificationController.markAllAsRead);

export default router;

import { Notification } from '../../models/Notification';
import { getFirestoreDb } from '../../config/firebase';
import { NotFoundError } from '../../utils/errors';

const memoryNotificationStore = new Map<string, Notification[]>();

export class NotificationService {
  public static async getNotifications(userId: string): Promise<Notification[]> {
    const db = getFirestoreDb();
    if (!db) {
      return memoryNotificationStore.get(userId) || [];
    }

    const snapshot = await db.collection('users').doc(userId).collection('notifications').orderBy('createdAt', 'desc').get();
    return snapshot.docs.map((doc: { data: () => unknown }) => doc.data() as Notification);
  }

  public static async createNotification(
    userId: string,
    params: { title: string; message: string; type?: string; orderId?: string }
  ): Promise<Notification> {
    const now = Date.now();
    const notificationId = `notif_${now}_${Math.random().toString(36).substring(2, 7)}`;

    const notification: Notification = {
      id: notificationId,
      userId,
      title: params.title,
      message: params.message,
      timestamp: now,
      isRead: false,
      type: params.type || 'SYSTEM',
      orderId: params.orderId,
      createdAt: now,
    };

    const db = getFirestoreDb();
    if (!db) {
      const list = memoryNotificationStore.get(userId) || [];
      list.unshift(notification);
      memoryNotificationStore.set(userId, list);
      return notification;
    }

    await db.collection('users').doc(userId).collection('notifications').doc(notificationId).set(notification);
    return notification;
  }

  public static async markAsRead(userId: string, notificationId: string): Promise<Notification> {
    const db = getFirestoreDb();
    if (!db) {
      const list = memoryNotificationStore.get(userId) || [];
      const item = list.find((n) => n.id === notificationId);
      if (!item) throw new NotFoundError(`Notification ${notificationId} not found.`);
      item.isRead = true;
      return item;
    }

    const docRef = db.collection('users').doc(userId).collection('notifications').doc(notificationId);
    const doc = await docRef.get();
    if (!doc.exists) throw new NotFoundError(`Notification ${notificationId} not found.`);

    await docRef.update({ isRead: true });
    const updated = { ...(doc.data() as Notification), isRead: true };
    return updated;
  }

  public static async markAllAsRead(userId: string): Promise<void> {
    const db = getFirestoreDb();
    if (!db) {
      const list = memoryNotificationStore.get(userId) || [];
      list.forEach((n) => (n.isRead = true));
      return;
    }

    const batch = db.batch();
    const snapshot = await db.collection('users').doc(userId).collection('notifications').where('isRead', '==', false).get();
    snapshot.docs.forEach((doc: { ref: FirebaseFirestore.DocumentReference }) => batch.update(doc.ref, { isRead: true }));
    await batch.commit();
  }
}

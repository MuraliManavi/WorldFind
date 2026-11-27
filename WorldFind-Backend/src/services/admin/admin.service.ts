import { Order, OrderStatus } from '../../models/Order';
import { getFirestoreDb } from '../../config/firebase';
import { NotFoundError, BadRequestError } from '../../utils/errors';
import { logger } from '../../utils/logger';

export class AdminService {
  public static async getDashboardStats(): Promise<{
    totalOrders: number;
    totalRevenue: number;
    totalUsers: number;
    pendingOrders: number;
  }> {
    const db = getFirestoreDb();
    if (!db) {
      return {
        totalOrders: 0,
        totalRevenue: 0,
        totalUsers: 1,
        pendingOrders: 0,
      };
    }

    const ordersSnap = await db.collection('orders').get();
    const usersSnap = await db.collection('users').get();

    let totalRevenue = 0;
    let pendingOrders = 0;

    ordersSnap.docs.forEach((doc: { data: () => unknown }) => {
      const order = doc.data() as Order;
      if (order.paymentStatus === 'PAID' || order.orderStatus === 'CONFIRMED' || order.orderStatus === 'DELIVERED') {
        totalRevenue += order.totalAmount || 0;
      }
      if (order.orderStatus === 'PAYMENT_PENDING' || order.orderStatus === 'PLACED') {
        pendingOrders++;
      }
    });

    return {
      totalOrders: ordersSnap.size,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      totalUsers: usersSnap.size,
      pendingOrders,
    };
  }

  public static async getAllOrders(): Promise<Order[]> {
    const db = getFirestoreDb();
    if (!db) {
      return [];
    }

    const snapshot = await db.collection('orders').orderBy('createdAt', 'desc').get();
    return snapshot.docs.map((doc: { data: () => unknown }) => doc.data() as Order);
  }

  public static async updateOrderStatus(
    orderId: string,
    status: OrderStatus,
    trackingNumber?: string,
    courierName?: string
  ): Promise<Order> {
    const db = getFirestoreDb();
    if (!db) {
      throw new BadRequestError('Firestore database not available in non-persistent mode.');
    }

    const docRef = db.collection('orders').doc(orderId);
    const doc = await docRef.get();
    if (!doc.exists) {
      throw new NotFoundError(`Order ${orderId} not found.`);
    }

    const order = doc.data() as Order;
    const now = Date.now();

    order.orderStatus = status;
    if (trackingNumber) order.trackingNumber = trackingNumber;
    if (courierName) order.courierName = courierName;
    order.updatedAt = now;

    await docRef.set(order);
    logger.info(`[AdminService] Order ${orderId} status updated to ${status} by admin.`);

    return order;
  }

  public static async getAllUsers(): Promise<any[]> {
    const db = getFirestoreDb();
    if (!db) {
      return [];
    }

    const snapshot = await db.collection('users').get();
    return snapshot.docs.map((doc: { data: () => unknown }) => doc.data());
  }

  public static async getWebhookLogs(): Promise<any[]> {
    const db = getFirestoreDb();
    if (!db) {
      return [];
    }

    const snapshot = await db.collection('webhook_events').orderBy('receivedAt', 'desc').limit(50).get();
    return snapshot.docs.map((doc: { data: () => unknown }) => doc.data());
  }
}

import { Order, OrderStatus } from '../../models/Order';
import { WorldFindProduct } from '../../models/Product';
import { getFirestoreDb } from '../../config/firebase';
import { NotFoundError, BadRequestError } from '../../utils/errors';
import { logger } from '../../utils/logger';

export class AdminService {
  public static async getDashboardStats(): Promise<{
    totalOrders: number;
    totalRevenue: number;
    totalUsers: number;
    pendingOrders: number;
    totalProducts: number;
  }> {
    const db = getFirestoreDb();
    if (!db) {
      return {
        totalOrders: 0,
        totalRevenue: 0,
        totalUsers: 1,
        pendingOrders: 0,
        totalProducts: 0,
      };
    }

    const [ordersSnap, usersSnap, productsSnap] = await Promise.all([
      db.collection('orders').get(),
      db.collection('users').get(),
      db.collection('product_cache').get(),
    ]);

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
      totalProducts: productsSnap.size,
    };
  }

  public static async getAllOrders(): Promise<Order[]> {
    const db = getFirestoreDb();
    if (!db) return [];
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
    if (!db) throw new BadRequestError('Firestore database not available in non-persistent mode.');

    const docRef = db.collection('orders').doc(orderId);
    const doc = await docRef.get();
    if (!doc.exists) throw new NotFoundError(`Order ${orderId} not found.`);

    const order = doc.data() as Order;
    order.orderStatus = status;
    if (trackingNumber) order.trackingNumber = trackingNumber;
    if (courierName) order.courierName = courierName;
    order.updatedAt = Date.now();

    await docRef.set(order);
    logger.info(`[AdminService] Order ${orderId} status updated to ${status}.`);
    return order;
  }

  public static async getAllUsers(): Promise<any[]> {
    const db = getFirestoreDb();
    if (!db) return [];
    const snapshot = await db.collection('users').get();
    return snapshot.docs.map((doc: { data: () => unknown }) => doc.data());
  }

  public static async deleteUser(userId: string): Promise<void> {
    const db = getFirestoreDb();
    if (!db) return;
    await db.collection('users').doc(userId).delete();
    logger.info(`[AdminService] User ${userId} deleted by admin.`);
  }

  public static async getAllProducts(): Promise<WorldFindProduct[]> {
    const db = getFirestoreDb();
    if (!db) return [];
    const snapshot = await db.collection('product_cache').limit(100).get();
    return snapshot.docs.map((doc: { data: () => unknown }) => doc.data() as WorldFindProduct);
  }

  public static async addProduct(productData: Partial<WorldFindProduct>): Promise<WorldFindProduct> {
    const db = getFirestoreDb();
    const productId = `prod_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const newProduct: WorldFindProduct = {
      id: productId,
      title: productData.title || 'New Product',
      description: productData.description || '',
      imageUrl: productData.imageUrl || '',
      smallImages: productData.smallImages || [],
      category: productData.category || { id: 'general', name: 'General' },
      categoryId: productData.categoryId || 'general',
      categoryName: productData.categoryName || 'General',
      price: productData.price || { amount: 100, currency: 'INR', formatted: '₹100.00' },
      priceInINR: productData.priceInINR || 100,
      originalPriceInINR: productData.originalPriceInINR,
      currency: 'INR',
      discountPercent: productData.discountPercent || 0,
      rating: productData.rating || 5.0,
      country: productData.country || { code: 'IN', name: 'India' },
      countryId: 'IN',
      countryName: 'India',
      countryCode: 'IN',
      currencyCode: 'INR',
      currencySymbol: '₹',
      localPrice: productData.localPrice || 100,
      deliveryEstimate: '3-7 days',
      availability: true,
      source: 'aliexpress',
    };

    if (!db) return newProduct;
    await db.collection('product_cache').doc(productId).set(newProduct);
    logger.info(`[AdminService] Custom product added: productId=${productId}`);
    return newProduct;
  }

  public static async updateProduct(productId: string, productData: Partial<WorldFindProduct>): Promise<WorldFindProduct> {
    const db = getFirestoreDb();
    if (!db) throw new BadRequestError('Firestore database not available.');

    const docRef = db.collection('product_cache').doc(productId);
    const doc = await docRef.get();
    if (!doc.exists) throw new NotFoundError(`Product ${productId} not found.`);

    const existing = doc.data() as WorldFindProduct;
    const updated = { ...existing, ...productData, id: productId };
    await docRef.set(updated);
    logger.info(`[AdminService] Product ${productId} updated by admin.`);
    return updated;
  }

  public static async deleteProduct(productId: string): Promise<void> {
    const db = getFirestoreDb();
    if (!db) return;
    await db.collection('product_cache').doc(productId).delete();
    logger.info(`[AdminService] Product ${productId} deleted by admin.`);
  }

  public static async getAllCategories(): Promise<any[]> {
    const db = getFirestoreDb();
    if (!db) return [];
    const snapshot = await db.collection('categories').get();
    return snapshot.docs.map((doc: { data: () => unknown }) => doc.data());
  }

  public static async addCategory(catData: { id: string; name: string; parentId?: string; icon?: string }): Promise<any> {
    const db = getFirestoreDb();
    const catId = catData.id || `cat_${Date.now()}`;
    const newCat = { id: catId, name: catData.name, parentId: catData.parentId || null, icon: catData.icon || '📦' };
    if (!db) return newCat;
    await db.collection('categories').doc(catId).set(newCat);
    return newCat;
  }

  public static async deleteCategory(catId: string): Promise<void> {
    const db = getFirestoreDb();
    if (!db) return;
    await db.collection('categories').doc(catId).delete();
  }

  public static async getWebhookLogs(): Promise<any[]> {
    const db = getFirestoreDb();
    if (!db) return [];
    const snapshot = await db.collection('webhook_events').orderBy('receivedAt', 'desc').limit(50).get();
    return snapshot.docs.map((doc: { data: () => unknown }) => doc.data());
  }
}

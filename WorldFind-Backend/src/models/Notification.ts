export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  timestamp: number;
  isRead: boolean;
  type: string;
  orderId?: string;
  createdAt: number;
}

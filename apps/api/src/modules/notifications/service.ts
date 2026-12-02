import { Notification } from "./model.js";
import { AppError } from "../../utils/AppError.js";

export async function listForUser(userId: string) {
  return Notification.find({ userId }).sort({ createdAt: -1 }).limit(100).lean();
}

export async function unreadCount(userId: string) {
  return Notification.countDocuments({ userId, isRead: false });
}

export async function markRead(userId: string, notificationId: string) {
  const notification = await Notification.findOneAndUpdate(
    { _id: notificationId, userId },
    { $set: { isRead: true } },
    { new: true },
  ).lean();
  if (!notification) throw new AppError(404, "Notification not found");
  return notification;
}

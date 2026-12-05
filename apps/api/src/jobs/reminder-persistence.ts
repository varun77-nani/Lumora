import { Types } from "mongoose";
import { Notification } from "../modules/notifications/model.js";
import type { Reminder } from "./reminder-logic.js";

export async function ensureReminderIndex(): Promise<void> {
  await Notification.collection.createIndex(
    { reminderKey: 1 },
    { unique: true, partialFilterExpression: { reminderKey: { $type: "string" } }, name: "unique_reminder_key" },
  );
}

export async function createReminder(
  reminder: Reminder,
  emit: (userId: string, event: string, payload: unknown) => void,
): Promise<void> {
  try {
    const notification = await Notification.create({
      reminderKey: reminder.key,
      userId: new Types.ObjectId(reminder.userId),
      type: reminder.type,
      title: reminder.title,
      body: reminder.body,
      entityRef: reminder.entityRef && {
        kind: reminder.entityRef.kind,
        id: new Types.ObjectId(reminder.entityRef.id),
      },
    });
    emit(reminder.userId, "notification:new", {
      id: String(notification._id),
      type: notification.type,
      title: notification.title,
      body: notification.body,
      createdAt: notification.createdAt,
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000
      && await Notification.exists({ reminderKey: reminder.key })) return;
    throw error;
  }
}

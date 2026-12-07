import { Queue, Worker } from "bullmq";
import { Types } from "mongoose";
import { redis } from "../config/redis.js";
import { Notification } from "../modules/notifications/model.js";
import { emitToUser } from "../sockets/index.js";

interface NotificationPayload {
  userId: string;
  type: "application" | "task" | "deadline" | "feedback" | "attendance" | "certificate" | "system";
  title: string;
  body: string;
  entityRef?: { kind: string; id: string };
  dedupeKey?: string;
}

let notificationQueue: Queue<NotificationPayload> | undefined;

function getNotificationQueue(): Queue<NotificationPayload> {
  notificationQueue ??= new Queue<NotificationPayload>("lumora-notifications", {
    connection: redis,
  });
  return notificationQueue;
}

export async function enqueueNotification(payload: NotificationPayload): Promise<void> {
  await getNotificationQueue().add("create", payload, {
    ...(payload.dedupeKey ? { jobId: payload.dedupeKey } : {}),
    attempts: 4,
    backoff: { type: "exponential", delay: 1000 },
    removeOnComplete: 1000,
    removeOnFail: 5000,
  });
}

export function startNotificationWorker(): Worker<NotificationPayload> {
  const worker = new Worker<NotificationPayload>(
    "lumora-notifications",
    async (job) => {
      const { userId, entityRef, dedupeKey, ...notificationData } = job.data;
      const notification = {
        ...notificationData,
        userId: new Types.ObjectId(userId),
        entityRef: entityRef
          ? { kind: entityRef.kind, id: new Types.ObjectId(entityRef.id) }
          : undefined,
      };
      const createdNotification = dedupeKey
        ? await Notification.findOneAndUpdate(
          { reminderKey: dedupeKey },
          { $setOnInsert: { ...notification, reminderKey: dedupeKey } },
          { new: true, upsert: true, setDefaultsOnInsert: true },
        )
        : await Notification.create(notification);
      emitToUser(userId, "notification:new", {
        id: String(createdNotification._id),
        type: createdNotification.type,
        title: createdNotification.title,
        body: createdNotification.body,
        createdAt: createdNotification.createdAt,
      });
    },
    { connection: redis.duplicate() },
  );
  worker.on("failed", (job, error) => {
    console.error(`Notification job ${job?.id ?? "unknown"} failed`, error);
  });
  return worker;
}

export async function closeNotificationQueue(): Promise<void> {
  if (notificationQueue) await notificationQueue.close();
}

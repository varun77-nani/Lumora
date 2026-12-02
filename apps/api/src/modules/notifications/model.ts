import { model, Schema, type Document, type Types } from "mongoose";

export interface NotificationDocument extends Document {
  userId: Types.ObjectId;
  type: "application" | "task" | "deadline" | "feedback" | "attendance" | "certificate" | "system";
  title: string;
  body: string;
  entityRef?: { kind: string; id: Types.ObjectId };
  isRead: boolean;
  createdAt: Date;
}

const notificationSchema = new Schema<NotificationDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: {
      type: String,
      enum: ["application", "task", "deadline", "feedback", "attendance", "certificate", "system"],
      required: true,
    },
    title: { type: String, required: true, maxlength: 160 },
    body: { type: String, required: true, maxlength: 1000 },
    entityRef: {
      kind: { type: String, maxlength: 80 },
      id: { type: Schema.Types.ObjectId },
    },
    isRead: { type: Boolean, default: false, index: true },
  },
  { timestamps: true },
);

notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });
export const Notification = model<NotificationDocument>("Notification", notificationSchema);

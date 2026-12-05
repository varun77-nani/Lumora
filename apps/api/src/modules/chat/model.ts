import { model, Schema, type Document, type Types } from "mongoose";

interface ChatAttachmentDocument extends Types.Subdocument {
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storagePublicId: string;
}

interface MessageDocument extends Types.Subdocument {
  senderId: Types.ObjectId;
  content: string;
  readBy: Types.ObjectId[];
  createdAt: Date;
  attachments: Types.DocumentArray<ChatAttachmentDocument>;
}

const attachmentSchema = new Schema<ChatAttachmentDocument>(
  {
    originalName: { type: String, required: true, maxlength: 255 },
    mimeType: {
      type: String,
      enum: [
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ],
      required: true,
    },
    sizeBytes: { type: Number, required: true, min: 1, max: 10 * 1024 * 1024 },
    storagePublicId: { type: String, required: true, select: false },
  },
  { _id: true },
);
attachmentSchema.set("toJSON", {
  transform: (_doc, ret) => {
    const safeRet: Record<string, unknown> = { ...ret };
    delete safeRet.storagePublicId;
    return safeRet;
  },
});

export interface ConversationDocument extends Document {
  participants: Types.ObjectId[];
  type: "oneToOne" | "group";
  title?: string;
  lastMessageAt?: Date;
  messages: Types.DocumentArray<MessageDocument>;
}

const messageSchema = new Schema<MessageDocument>(
  {
    senderId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    content: { type: String, required: true, maxlength: 5000, default: "" },
    readBy: [{ type: Schema.Types.ObjectId, ref: "User" }],
    createdAt: { type: Date, default: Date.now },
    attachments: {
      type: [attachmentSchema],
      default: [],
      validate: (attachments: unknown[]) => attachments.length <= 1,
    },
  },
  { _id: true },
);

const conversationSchema = new Schema<ConversationDocument>(
  {
    participants: [{ type: Schema.Types.ObjectId, ref: "User", required: true }],
    type: { type: String, enum: ["oneToOne", "group"], default: "oneToOne" },
    title: { type: String, maxlength: 120 },
    lastMessageAt: { type: Date, default: Date.now, index: true },
    messages: { type: [messageSchema], default: [] },
  },
  { timestamps: true },
);

conversationSchema.index({ participants: 1, lastMessageAt: -1 });
export const Conversation = model<ConversationDocument>("Conversation", conversationSchema);

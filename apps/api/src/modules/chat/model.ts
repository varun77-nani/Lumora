import { model, Schema, type Document, type Types } from "mongoose";

interface MessageDocument extends Types.Subdocument {
  senderId: Types.ObjectId;
  content: string;
  readBy: Types.ObjectId[];
  createdAt: Date;
}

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
    content: { type: String, required: true, maxlength: 5000 },
    readBy: [{ type: Schema.Types.ObjectId, ref: "User" }],
    createdAt: { type: Date, default: Date.now },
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

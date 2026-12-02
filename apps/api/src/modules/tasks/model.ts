import { model, Schema, type Document, type Types } from "mongoose";

export interface TaskDocument extends Document {
  allocationId: Types.ObjectId;
  mentorId: Types.ObjectId;
  title: string;
  description: string;
  priority: "low" | "medium" | "high" | "critical";
  deadline: Date;
  status: "assigned" | "in-progress" | "submitted" | "reviewed";
}

const taskSchema = new Schema<TaskDocument>(
  {
    allocationId: { type: Schema.Types.ObjectId, ref: "Allocation", required: true, index: true },
    mentorId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    priority: { type: String, enum: ["low", "medium", "high", "critical"], default: "medium" },
    deadline: { type: Date, required: true, index: true },
    status: { type: String, enum: ["assigned", "in-progress", "submitted", "reviewed"], default: "assigned" },
  },
  { timestamps: true },
);

taskSchema.index({ allocationId: 1, deadline: 1, status: 1 });
export const Task = model<TaskDocument>("Task", taskSchema);

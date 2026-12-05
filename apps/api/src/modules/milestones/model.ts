import { model, Schema, type Document, type Types } from "mongoose";

export interface MilestoneDocument extends Document {
  allocationId: Types.ObjectId;
  title: string;
  dueDate: Date;
  completed: boolean;
}

const milestoneSchema = new Schema<MilestoneDocument>({
  allocationId: { type: Schema.Types.ObjectId, ref: "Allocation", required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  dueDate: { type: Date, required: true },
  completed: { type: Boolean, default: false, required: true },
}, { timestamps: true });

milestoneSchema.index({ allocationId: 1, dueDate: 1 });
export const Milestone = model<MilestoneDocument>("Milestone", milestoneSchema);

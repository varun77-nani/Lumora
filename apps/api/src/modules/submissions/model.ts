import { model, Schema, type Document, type Types } from "mongoose";

export interface SubmissionDocument extends Document {
  taskId: Types.ObjectId;
  studentId: Types.ObjectId;
  repoUrl?: string;
  liveUrl?: string;
  notes?: string;
  attachment?: { originalName: string; mimeType: string; sizeBytes: number };
  attachmentPublicId?: string;
  submittedAt: Date;
  feedback?: { mentorId: Types.ObjectId; comments: string; rating: number; givenAt: Date };
  status: "pending" | "reviewed";
}

const submissionSchema = new Schema<SubmissionDocument>(
  {
    taskId: { type: Schema.Types.ObjectId, ref: "Task", required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    repoUrl: { type: String, trim: true },
    liveUrl: { type: String, trim: true },
    notes: { type: String, maxlength: 3000 },
    attachment: {
      originalName: String,
      mimeType: String,
      sizeBytes: Number,
    },
    attachmentPublicId: { type: String, select: false },
    submittedAt: { type: Date, default: Date.now },
    feedback: {
      mentorId: { type: Schema.Types.ObjectId, ref: "User" },
      comments: { type: String, maxlength: 3000 },
      rating: { type: Number, min: 0, max: 10 },
      givenAt: Date,
    },
    status: { type: String, enum: ["pending", "reviewed"], default: "pending" },
  },
  { timestamps: true },
);

export const Submission = model<SubmissionDocument>("Submission", submissionSchema);

import { applicationStatuses } from "@lumora/shared-types";
import { model, Schema, type Document, type Types } from "mongoose";

export interface ApplicationDocument extends Document {
  internshipId: Types.ObjectId;
  studentId: Types.ObjectId;
  resumeSnapshotDocumentId?: Types.ObjectId;
  coverLetter?: string;
  status: (typeof applicationStatuses)[number];
  timeline: { status: string; at: Date; by?: Types.ObjectId; note?: string }[];
  createdAt: Date;
  updatedAt: Date;
}

const applicationSchema = new Schema<ApplicationDocument>(
  {
    internshipId: { type: Schema.Types.ObjectId, ref: "Internship", required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    resumeSnapshotDocumentId: { type: Schema.Types.ObjectId, ref: "Document" },
    coverLetter: { type: String, maxlength: 3000 },
    status: { type: String, enum: applicationStatuses, default: "Applied", index: true },
    timeline: {
      type: [{
        status: { type: String, enum: applicationStatuses, required: true },
        at: { type: Date, default: Date.now },
        by: { type: Schema.Types.ObjectId, ref: "User" },
        note: { type: String, maxlength: 500 },
      }],
      default: [],
    },
  },
  { timestamps: true },
);

applicationSchema.index({ internshipId: 1, studentId: 1 }, { unique: true });
applicationSchema.index({ studentId: 1, status: 1 });

export const Application = model<ApplicationDocument>("Application", applicationSchema);

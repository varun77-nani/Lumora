import { model, Schema, type Document, type Types } from "mongoose";

export interface AllocationDocument extends Document {
  applicationId: Types.ObjectId;
  internshipId: Types.ObjectId;
  studentId: Types.ObjectId;
  companyId: Types.ObjectId;
  mentorId?: Types.ObjectId;
  startDate?: Date;
  endDate?: Date;
  status: "active" | "completed" | "terminated";
  evaluationSummary?: { overallScore?: number; taskCompletionRate?: number; attendanceRate?: number; finalRemarks?: string };
}

const allocationSchema = new Schema<AllocationDocument>(
  {
    applicationId: { type: Schema.Types.ObjectId, ref: "Application", required: true, unique: true },
    internshipId: { type: Schema.Types.ObjectId, ref: "Internship", required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "CompanyProfile", required: true, index: true },
    mentorId: { type: Schema.Types.ObjectId, ref: "User", index: true },
    startDate: Date,
    endDate: Date,
    status: { type: String, enum: ["active", "completed", "terminated"], default: "active", index: true },
    evaluationSummary: {
      overallScore: { type: Number, min: 0, max: 10 },
      taskCompletionRate: { type: Number, min: 0, max: 100 },
      attendanceRate: { type: Number, min: 0, max: 100 },
      finalRemarks: { type: String, maxlength: 2000 },
    },
  },
  { timestamps: true },
);

allocationSchema.index({ mentorId: 1, status: 1 });
export const Allocation = model<AllocationDocument>("Allocation", allocationSchema);

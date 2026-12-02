import { model, Schema, type Document, type Types } from "mongoose";

export interface CertificateDocument extends Document {
  allocationId: Types.ObjectId;
  studentId: Types.ObjectId;
  internshipId: Types.ObjectId;
  certificateNumber: string;
  verificationHash: string;
  status: "pending" | "ready" | "failed";
  publicId?: string;
  url?: string;
  issuedAt: Date;
}

const certificateSchema = new Schema<CertificateDocument>(
  {
    allocationId: { type: Schema.Types.ObjectId, ref: "Allocation", required: true, unique: true },
    studentId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    internshipId: { type: Schema.Types.ObjectId, ref: "Internship", required: true },
    certificateNumber: { type: String, required: true, unique: true },
    verificationHash: { type: String, required: true, unique: true, select: false },
    status: { type: String, enum: ["pending", "ready", "failed"], default: "pending", index: true },
    publicId: { type: String, select: false },
    url: { type: String, select: false },
    issuedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

certificateSchema.index({ studentId: 1, issuedAt: -1 });
export const Certificate = model<CertificateDocument>("Certificate", certificateSchema);

const certificateSequenceSchema = new Schema(
  {
    year: { type: Number, required: true, unique: true },
    sequence: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);

export const CertificateSequence = model("CertificateSequence", certificateSequenceSchema);

import { model, Schema, type Document, type Types } from "mongoose";

export interface CompanyProfileDocument extends Document {
  userId: Types.ObjectId;
  companyName: string;
  website?: string;
  industry?: string;
  location?: string;
  description?: string;
  verificationStatus: "pending" | "verified" | "rejected";
}

const companyProfileSchema = new Schema<CompanyProfileDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    companyName: { type: String, required: true, trim: true, maxlength: 160 },
    website: { type: String, trim: true },
    industry: { type: String, trim: true, maxlength: 120 },
    location: { type: String, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 5000 },
    verificationStatus: {
      type: String,
      enum: ["pending", "verified", "rejected"],
      default: "pending",
    },
  },
  { timestamps: true },
);

export const CompanyProfile = model<CompanyProfileDocument>("CompanyProfile", companyProfileSchema);

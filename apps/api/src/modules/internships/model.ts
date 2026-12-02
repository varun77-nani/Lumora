import { model, Schema, type Document, type Types } from "mongoose";

export interface InternshipDocument extends Document {
  companyId: Types.ObjectId;
  title: string;
  domain: string;
  description: string;
  location?: string;
  mode: "remote" | "onsite" | "hybrid";
  durationMonths?: number;
  stipendAmount?: number;
  requiredSkills: string[];
  preferredSkills: string[];
  openings: number;
  deadline: Date;
  startDate?: Date;
  status: "draft" | "published" | "closed";
}

const internshipSchema = new Schema<InternshipDocument>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "CompanyProfile", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    domain: { type: String, required: true, trim: true, maxlength: 120, index: true },
    description: { type: String, required: true, maxlength: 10000 },
    location: { type: String, trim: true, maxlength: 160 },
    mode: { type: String, enum: ["remote", "onsite", "hybrid"], default: "onsite" },
    durationMonths: { type: Number, min: 1, max: 36 },
    stipendAmount: { type: Number, min: 0 },
    requiredSkills: { type: [String], default: [] },
    preferredSkills: { type: [String], default: [] },
    openings: { type: Number, min: 1, default: 1 },
    deadline: { type: Date, required: true, index: true },
    startDate: Date,
    status: { type: String, enum: ["draft", "published", "closed"], default: "draft", index: true },
  },
  { timestamps: true },
);

internshipSchema.index({ title: "text", description: "text", domain: "text" });
internshipSchema.index({ status: 1, deadline: 1, location: 1 });

export const Internship = model<InternshipDocument>("Internship", internshipSchema);

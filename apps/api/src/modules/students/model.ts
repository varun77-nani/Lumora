import { model, Schema, type Document, type Types } from "mongoose";

export interface StudentProfileDocument extends Document {
  userId: Types.ObjectId;
  college?: string;
  degree?: string;
  branch?: string;
  graduationYear?: number;
  cgpa?: number;
  phone?: string;
  location?: string;
  bio?: string;
  skills: { name: string; level: string }[];
  interests: string[];
  experience: { company: string; role: string; startMonth?: string; endMonth?: string; summary?: string }[];
  certifications: { name: string; issuer?: string; issueMonth?: string; credentialUrl?: string }[];
  resumeUrl?: string;
  resumeDocumentId?: Types.ObjectId;
  resumeAnalysisStatus?: "pending" | "completed" | "failed";
  resumeParsed?: {
    skills: string[];
    education: { institution?: string; degree?: string; year?: number }[];
    experience: { company?: string; role?: string; summary?: string }[];
    keywords: string[];
    confidence: number;
    analysisVersion: string;
    parsedAt: Date;
  };
}

const studentProfileSchema = new Schema<StudentProfileDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    college: { type: String, trim: true, maxlength: 160 },
    degree: { type: String, trim: true, maxlength: 120 },
    branch: { type: String, trim: true, maxlength: 120 },
    graduationYear: { type: Number, min: 2000, max: 2100 },
    cgpa: { type: Number, min: 0, max: 10 },
    phone: { type: String, trim: true, maxlength: 40 },
    location: { type: String, trim: true, maxlength: 160 },
    bio: { type: String, trim: true, maxlength: 2000 },
    skills: {
      type: [{ name: { type: String, trim: true }, level: { type: String, default: "intermediate" } }],
      default: [],
    },
    interests: { type: [String], default: [] },
    experience: {
      type: [{
        company: { type: String, required: true, trim: true, maxlength: 160 },
        role: { type: String, required: true, trim: true, maxlength: 160 },
        startMonth: String,
        endMonth: String,
        summary: { type: String, trim: true, maxlength: 2000 },
      }],
      default: [],
    },
    certifications: {
      type: [{
        name: { type: String, required: true, trim: true, maxlength: 160 },
        issuer: { type: String, trim: true, maxlength: 160 },
        issueMonth: String,
        credentialUrl: { type: String, trim: true, maxlength: 1000 },
      }],
      default: [],
    },
    resumeUrl: String,
    resumeDocumentId: { type: Schema.Types.ObjectId, ref: "Document" },
    resumeAnalysisStatus: { type: String, enum: ["pending", "completed", "failed"] },
    resumeParsed: {
      skills: [String],
      education: [{ institution: String, degree: String, year: Number }],
      experience: [{ company: String, role: String, summary: String }],
      keywords: [String],
      confidence: { type: Number, min: 0, max: 1 },
      analysisVersion: String,
      parsedAt: Date,
    },
  },
  { timestamps: true },
);

export const StudentProfile = model<StudentProfileDocument>("StudentProfile", studentProfileSchema);

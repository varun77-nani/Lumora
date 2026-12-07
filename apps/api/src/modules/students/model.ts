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
  preferredModes: ("remote" | "onsite" | "hybrid")[];
  preferredLocations: string[];
  ignoredResumeSkills: string[];
  experience: { company: string; role: string; startMonth?: string; endMonth?: string; summary?: string }[];
  certifications: { name: string; issuer?: string; issueMonth?: string; credentialUrl?: string }[];
  resumeUrl?: string;
  resumeDocumentId?: Types.ObjectId;
  resumeAnalysisStatus?: "pending" | "processing" | "completed" | "failed";
  resumeAnalysisError?: string;
  resumeParsed?: {
    fullName?: string | null;
    email?: string | null;
    phone?: string | null;
    professionalSummary?: string | null;
    skills: string[];
    interests?: string[];
    achievements?: string[];
    education: { institution?: string | null; degree?: string | null; branch?: string | null; year?: number | null; grade?: string | null; description?: string | null }[];
    experience: { company?: string | null; role?: string | null; duration?: string | null; summary?: string | null }[];
    projects: { name?: string | null; description?: string | null; technologies: string[] }[];
    certifications: { name: string; issuer?: string | null; date?: string | null }[];
    keywords: string[];
    confidence: number;
    analysisVersion: string;
    analysisMethod?: "rules" | "spacy";
    analysisWarnings?: string[];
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
    preferredModes: { type: [{ type: String, enum: ["remote", "onsite", "hybrid"] }], default: [] },
    preferredLocations: { type: [{ type: String, trim: true, maxlength: 160 }], default: [] },
    ignoredResumeSkills: { type: [{ type: String, trim: true, maxlength: 100 }], default: [] },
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
    resumeAnalysisStatus: { type: String, enum: ["pending", "processing", "completed", "failed"] },
    resumeAnalysisError: { type: String, maxlength: 500 },
    resumeParsed: {
      fullName: String,
      email: String,
      phone: String,
      professionalSummary: String,
      skills: [String],
      interests: [String],
      achievements: [String],
      education: [{ institution: String, degree: String, branch: String, year: Number, grade: String, description: String }],
      experience: [{ company: String, role: String, duration: String, summary: String }],
      projects: [{ name: String, description: String, technologies: [String] }],
      certifications: [{ name: String, issuer: String, date: String }],
      keywords: [String],
      confidence: { type: Number, min: 0, max: 1 },
      analysisVersion: String,
      analysisMethod: { type: String, enum: ["rules", "spacy"] },
      analysisWarnings: [String],
      parsedAt: Date,
    },
  },
  { timestamps: true },
);

export const StudentProfile = model<StudentProfileDocument>("StudentProfile", studentProfileSchema);

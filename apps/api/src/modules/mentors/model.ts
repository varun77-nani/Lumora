import { model, Schema, type Document, type Types } from "mongoose";

export interface MentorProfileDocument extends Document {
  userId: Types.ObjectId;
  companyId?: Types.ObjectId;
  designation?: string;
  expertise: string[];
}

const mentorProfileSchema = new Schema<MentorProfileDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    companyId: { type: Schema.Types.ObjectId, ref: "CompanyProfile" },
    designation: { type: String, trim: true, maxlength: 120 },
    expertise: { type: [String], default: [] },
  },
  { timestamps: true },
);

export const MentorProfile = model<MentorProfileDocument>("MentorProfile", mentorProfileSchema);

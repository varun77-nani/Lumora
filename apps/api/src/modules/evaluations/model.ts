import { model, Schema, type Document, type Types } from "mongoose";

const scoreSchema = new Schema(
  {
    taskCompletion: { type: Number, min: 0, max: 10, required: true },
    attendance: { type: Number, min: 0, max: 10, required: true },
    technicalSkill: { type: Number, min: 0, max: 10, required: true },
    communication: { type: Number, min: 0, max: 10, required: true },
    feedback: { type: Number, min: 0, max: 10, required: true },
  },
  { _id: false },
);

export interface EvaluationDocument extends Document {
  allocationId: Types.ObjectId;
  studentId: Types.ObjectId;
  mentorId: Types.ObjectId;
  scores: {
    taskCompletion: number;
    attendance: number;
    technicalSkill: number;
    communication: number;
    feedback: number;
  };
  overallScore: number;
  remarks?: string;
  period: "monthly" | "midterm" | "final";
}

const evaluationSchema = new Schema<EvaluationDocument>(
  {
    allocationId: { type: Schema.Types.ObjectId, ref: "Allocation", required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    mentorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    scores: { type: scoreSchema, required: true },
    overallScore: { type: Number, min: 0, max: 10, required: true },
    remarks: { type: String, maxlength: 2000 },
    period: { type: String, enum: ["monthly", "midterm", "final"], default: "final" },
  },
  { timestamps: true },
);

export const Evaluation = model<EvaluationDocument>("Evaluation", evaluationSchema);

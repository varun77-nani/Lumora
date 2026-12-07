import { Types } from "mongoose";
import type { z } from "zod";
import { evaluationSchema } from "@lumora/shared-validation";
import { Allocation } from "../allocations/model.js";
import { Evaluation } from "./model.js";
import { AppError } from "../../utils/AppError.js";
import { enqueueNotification } from "../../jobs/notifications.js";
import { generateIfEligible } from "../certificates/service.js";

type EvaluationInput = z.infer<typeof evaluationSchema>;

export async function create(mentorId: string, input: EvaluationInput) {
  const allocation = await Allocation.findOne({
    _id: input.allocationId,
    mentorId,
    status: { $in: ["active", "completed"] },
  });
  if (!allocation) throw new AppError(404, "Allocation assigned to this mentor not found");

  const scores = input.scores;
  const overallScore = Number(((
    scores.taskCompletion +
    scores.attendance +
    scores.technicalSkill +
    scores.communication +
    scores.feedback
  ) / 5).toFixed(2));

  const evaluation = await Evaluation.create({
    ...input,
    studentId: allocation.studentId,
    mentorId: new Types.ObjectId(mentorId),
    overallScore,
  });
  allocation.evaluationSummary = {
    ...allocation.evaluationSummary,
    overallScore,
    finalRemarks: input.remarks,
  };
  await allocation.save();
  if (input.period === "final" && allocation.status === "completed") {
    await generateIfEligible(String(allocation._id));
  }
  await enqueueNotification({
    userId: String(allocation.studentId),
    type: "feedback",
    title: "Evaluation published",
    body: `Your ${input.period} evaluation is ready.`,
    entityRef: { kind: "evaluation", id: String(evaluation._id) },
  });
  return evaluation;
}

export async function listForStudent(studentId: string) {
  return Evaluation.find({ studentId })
    .populate("mentorId", "name")
    .populate("allocationId", "internshipId status")
    .sort({ createdAt: -1 })
    .lean();
}

export async function listForAllocation(allocationId: string, user: { id: string; role: string }) {
  const allocation = await Allocation.findById(allocationId).lean();
  if (!allocation) throw new AppError(404, "Allocation not found");
  const allowed =
    String(allocation.studentId) === user.id ||
    String(allocation.mentorId) === user.id;
  if (!allowed) throw new AppError(403, "You cannot view evaluations for this allocation");

  return Evaluation.find({ allocationId: new Types.ObjectId(allocationId) })
    .sort({ createdAt: -1 })
    .lean();
}

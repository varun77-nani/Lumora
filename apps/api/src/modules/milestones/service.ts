import type { z } from "zod";
import { Allocation } from "../allocations/model.js";
import { AppError } from "../../utils/AppError.js";
import { Milestone } from "./model.js";
import type { createMilestoneSchema, updateMilestoneSchema } from "./validation.js";

type User = { id: string; role: string };
type CreateMilestone = z.infer<typeof createMilestoneSchema>;
type UpdateMilestone = z.infer<typeof updateMilestoneSchema>;

async function requireAllocation(allocationId: string, user: User) {
  const owner = user.role === "student" ? { studentId: user.id } : { mentorId: user.id };
  const allocation = await Allocation.findOne({ _id: allocationId, status: "active", ...owner })
    .select("_id").lean();
  if (!allocation) throw new AppError(404, "Active allocation not found");
}

export async function list(allocationId: string, user: User) {
  await requireAllocation(allocationId, user);
  return Milestone.find({ allocationId }).sort({ dueDate: 1, _id: 1 }).lean();
}

export async function create(allocationId: string, mentorId: string, input: CreateMilestone) {
  await requireAllocation(allocationId, { id: mentorId, role: "mentor" });
  return Milestone.create({ allocationId, ...input });
}

export async function update(allocationId: string, milestoneId: string, mentorId: string, input: UpdateMilestone) {
  await requireAllocation(allocationId, { id: mentorId, role: "mentor" });
  const milestone = await Milestone.findOneAndUpdate(
    { _id: milestoneId, allocationId },
    { $set: input },
    { new: true, runValidators: true },
  );
  if (!milestone) throw new AppError(404, "Milestone not found");
  return milestone;
}

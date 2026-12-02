import { Types } from "mongoose";
import type { z } from "zod";
import { createTaskSchema, updateTaskSchema } from "@lumora/shared-validation";
import { Allocation } from "../allocations/model.js";
import { CompanyProfile } from "../companies/model.js";
import { Task } from "./model.js";
import { AppError } from "../../utils/AppError.js";
import { enqueueNotification } from "../../jobs/notifications.js";

type CreateTask = z.infer<typeof createTaskSchema>;
type UpdateTask = z.infer<typeof updateTaskSchema>;

export async function create(mentorId: string, input: CreateTask) {
  const allocation = await Allocation.findOne({
    _id: input.allocationId,
    mentorId,
    status: "active",
  }).select("_id studentId");
  if (!allocation) throw new AppError(404, "Active allocation assigned to this mentor not found");
  const task = await Task.create({ ...input, mentorId });
  await enqueueNotification({
    userId: String(allocation.studentId),
    type: "task",
    title: "New task assigned",
    body: `Your mentor assigned "${task.title}".`,
    entityRef: { kind: "task", id: String(task._id) },
  });
  return task;
}

export async function update(mentorId: string, taskId: string, input: UpdateTask) {
  const task = await Task.findOneAndUpdate(
    { _id: taskId, mentorId },
    { $set: input },
    { new: true, runValidators: true },
  );
  if (!task) throw new AppError(404, "Task not found");
  return task;
}

export async function listForStudent(studentId: string) {
  const allocations = await Allocation.find({ studentId, status: "active" }).select("_id").lean();
  return Task.find({ allocationId: { $in: allocations.map((item) => item._id) } })
    .sort({ deadline: 1 })
    .lean();
}

export async function listForMentor(mentorId: string) {
  return Task.find({ mentorId }).sort({ deadline: 1 }).lean();
}

export async function listForAllocation(allocationId: string, user: { id: string; role: string }) {
  const allocation = await Allocation.findById(allocationId).lean();
  if (!allocation) throw new AppError(404, "Allocation not found");

  let authorized = String(allocation.studentId) === user.id || String(allocation.mentorId) === user.id;
  if (user.role === "company") {
    const company = await CompanyProfile.findOne({ userId: user.id }).select("_id").lean();
    authorized = Boolean(company && String(company._id) === String(allocation.companyId));
  }
  if (!authorized) throw new AppError(403, "You cannot view tasks for this allocation");

  return Task.find({ allocationId: new Types.ObjectId(allocationId) })
    .sort({ deadline: 1 })
    .lean();
}

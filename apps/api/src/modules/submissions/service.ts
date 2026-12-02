import { Types } from "mongoose";
import type { z } from "zod";
import { feedbackSchema, submissionSchema } from "@lumora/shared-validation";
import { Allocation } from "../allocations/model.js";
import { Task } from "../tasks/model.js";
import { Submission } from "./model.js";
import { AppError } from "../../utils/AppError.js";
import { enqueueNotification } from "../../jobs/notifications.js";

type SubmissionInput = z.infer<typeof submissionSchema>;
type FeedbackInput = z.infer<typeof feedbackSchema>;

export async function create(studentId: string, taskId: string, input: SubmissionInput) {
  const task = await Task.findById(taskId).select("allocationId status title mentorId").lean();
  if (!task) throw new AppError(404, "Task not found");
  const allocation = await Allocation.findOne({
    _id: task.allocationId,
    studentId,
    status: "active",
  }).select("_id");
  if (!allocation) throw new AppError(403, "Task is not assigned to this student");
  if (task.status === "reviewed") throw new AppError(409, "This task has already been reviewed");

  const submission = await Submission.create({
    taskId: new Types.ObjectId(taskId),
    studentId,
    ...input,
  });
  await Task.updateOne({ _id: taskId }, { $set: { status: "submitted" } });
  await enqueueNotification({
    userId: String(task.mentorId),
    type: "task",
    title: "Submission received",
    body: `A student submitted "${task.title}".`,
    entityRef: { kind: "submission", id: String(submission._id) },
  });
  return submission;
}

export async function listForStudent(studentId: string) {
  return Submission.find({ studentId })
    .populate("taskId", "title deadline status")
    .sort({ submittedAt: -1 })
    .lean();
}

export async function listForMentor(mentorId: string) {
  const tasks = await Task.find({ mentorId }).select("_id").lean();
  return Submission.find({ taskId: { $in: tasks.map((task) => task._id) } })
    .populate("taskId", "title deadline status")
    .populate("studentId", "name email")
    .sort({ submittedAt: -1 })
    .lean();
}

export async function giveFeedback(mentorId: string, submissionId: string, input: FeedbackInput) {
  const submission = await Submission.findById(submissionId);
  if (!submission) throw new AppError(404, "Submission not found");
  const task = await Task.findOne({ _id: submission.taskId, mentorId }).select("_id");
  if (!task) throw new AppError(403, "You are not the mentor assigned to this task");
  if (submission.status === "reviewed") throw new AppError(409, "Submission has already been reviewed");

  submission.feedback = {
    mentorId: new Types.ObjectId(mentorId),
    comments: input.comments,
    rating: input.rating,
    givenAt: new Date(),
  };
  submission.status = "reviewed";
  await submission.save();
  await Task.updateOne({ _id: task._id }, { $set: { status: "reviewed" } });
  await enqueueNotification({
    userId: String(submission.studentId),
    type: "feedback",
    title: "Mentor feedback received",
    body: `Your submission was reviewed (${input.rating}/10).`,
    entityRef: { kind: "submission", id: String(submission._id) },
  });
  return submission;
}

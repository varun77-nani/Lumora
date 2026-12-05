import { Types } from "mongoose";
import type { z } from "zod";
import { feedbackSchema, submissionSchema } from "@lumora/shared-validation";
import { Allocation } from "../allocations/model.js";
import { Task } from "../tasks/model.js";
import { Submission } from "./model.js";
import { AppError } from "../../utils/AppError.js";
import { enqueueNotification } from "../../jobs/notifications.js";
import { deletePrivateAsset, privateDownloadUrl, uploadPrivateAsset } from "../../integrations/storage.js";
import { assertPdfOrDocx, MAX_PRIVATE_FILE_BYTES, sanitizeFileName } from "../../utils/privateFileValidation.js";
import type { Role } from "@lumora/shared-types";

type SubmissionInput = z.infer<typeof submissionSchema>;
type FeedbackInput = z.infer<typeof feedbackSchema>;

export async function create(studentId: string, taskId: string, input: SubmissionInput, file?: Express.Multer.File) {
  if (file) {
    if (file.size < 1 || file.size > MAX_PRIVATE_FILE_BYTES) {
      throw new AppError(413, "Document must be 10 MB or smaller");
    }
    assertPdfOrDocx(file);
  }
  const task = await Task.findById(taskId).select("allocationId status title mentorId").lean();
  if (!task) throw new AppError(404, "Task not found");
  const allocation = await Allocation.findOne({
    _id: task.allocationId,
    studentId,
    status: "active",
  }).select("_id");
  if (!allocation) throw new AppError(403, "Task is not assigned to this student");
  if (task.status === "reviewed") throw new AppError(409, "This task has already been reviewed");

  const submissionId = new Types.ObjectId();
  const stored = file
    ? await uploadPrivateAsset(file.buffer, String(submissionId), `lumora/submissions/${studentId}`)
    : undefined;
  let submission;
  try {
    submission = await Submission.create({
      _id: submissionId,
      taskId: new Types.ObjectId(taskId),
      studentId,
      ...input,
      ...(file && stored ? {
        attachment: { originalName: sanitizeFileName(file.originalname), mimeType: file.mimetype, sizeBytes: file.size },
        attachmentPublicId: stored.publicId,
      } : {}),
    });
  } catch (error) {
    if (stored) {
      try {
        await deletePrivateAsset(stored.publicId);
      } catch (cleanupError) {
        console.error("Could not remove orphaned submission document", cleanupError);
      }
    }
    throw error;
  }
  await Task.updateOne({ _id: taskId }, { $set: { status: "submitted" } });
  await enqueueNotification({
    userId: String(task.mentorId),
    type: "task",
    title: "Submission received",
    body: `A student submitted "${task.title}".`,
    entityRef: { kind: "submission", id: String(submission._id) },
  });
  const result = submission.toObject();
  delete result.attachmentPublicId;
  return result;
}

export async function getAttachmentDownload(submissionId: string, userId: string, role: Role) {
  const submission = await Submission.findById(submissionId)
    .select("+attachmentPublicId studentId taskId attachment").lean();
  if (!submission || !submission.attachmentPublicId || !submission.attachment?.originalName) {
    throw new AppError(404, "Submission attachment not found");
  }
  const allowed = role === "student" && String(submission.studentId) === userId
    || role === "mentor" && Boolean(await Task.exists({ _id: submission.taskId, mentorId: userId }));
  if (!allowed) throw new AppError(403, "You cannot access this submission attachment");
  return {
    url: privateDownloadUrl(submission.attachmentPublicId, submission.attachment.originalName),
    expiresInSeconds: 600,
  };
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

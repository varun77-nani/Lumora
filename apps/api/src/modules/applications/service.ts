import type { z } from "zod";
import { applicationStatusSchema } from "@lumora/shared-validation";
import { CompanyProfile } from "../companies/model.js";
import { Internship } from "../internships/model.js";
import { Types } from "mongoose";
import { Application } from "./model.js";
import { AppError } from "../../utils/AppError.js";
import { enqueueNotification } from "../../jobs/notifications.js";
import { StudentProfile } from "../students/model.js";
import { Document } from "../documents/model.js";

type ApplicationStatus = z.infer<typeof applicationStatusSchema>;

export async function apply(
  studentId: string,
  input: { internshipId: string; coverLetter?: string },
) {
  const internship = await Internship.findOne({
    _id: input.internshipId,
    status: "published",
    deadline: { $gt: new Date() },
  }).select("_id companyId title");
  if (!internship) throw new AppError(404, "Internship is unavailable");

  const studentProfile = await StudentProfile.findOne({ userId: studentId })
    .select("resumeDocumentId")
    .lean();
  if (!studentProfile?.resumeDocumentId) {
    throw new AppError(422, "Upload a resume before applying");
  }
  const resume = await Document.findOne({
    _id: studentProfile.resumeDocumentId,
    ownerId: studentId,
    type: "resume",
  }).select("_id");
  if (!resume) throw new AppError(422, "Your resume is unavailable; upload it again");

  const application = await Application.create({
    internshipId: internship._id,
    studentId,
    resumeSnapshotDocumentId: resume._id,
    coverLetter: input.coverLetter,
    status: "Applied",
    timeline: [{ status: "Applied", by: studentId }],
  });
  const company = await CompanyProfile.findById(internship.companyId).select("userId").lean();
  if (!company) throw new AppError(500, "Internship company profile is unavailable");
  await enqueueNotification({
    userId: String(company.userId),
    type: "application",
    title: "New internship application",
    body: `A student applied for ${internship.title}.`,
    entityRef: { kind: "application", id: String(application._id) },
  });
  return application;
}

export async function listMine(studentId: string) {
  return Application.find({ studentId })
    .populate("internshipId", "title companyId status deadline")
    .sort({ createdAt: -1 })
    .lean();
}

export async function listForCompany(internshipId: string, userId: string) {
  const company = await CompanyProfile.findOne({ userId }).select("_id").lean();
  const internship = await Internship.findById(internshipId).select("companyId").lean();
  if (!company || !internship || String(internship.companyId) !== String(company._id)) {
    throw new AppError(404, "Internship not found");
  }

  return Application.find({ internshipId })
    .populate("studentId", "name email")
    .populate("resumeSnapshotDocumentId", "type originalName")
    .sort({ createdAt: -1 })
    .lean();
}

export async function changeStatus(
  internshipId: string,
  applicationId: string,
  userId: string,
  status: ApplicationStatus,
  note?: string,
) {
  const company = await CompanyProfile.findOne({ userId }).select("_id").lean();
  const internship = await Internship.findById(internshipId).select("companyId").lean();
  if (!company || !internship || String(internship.companyId) !== String(company._id)) {
    throw new AppError(404, "Internship not found");
  }

  const application = await Application.findOne({ _id: applicationId, internshipId });
  if (!application) throw new AppError(404, "Application not found");
  if (application.status === status) return application;

  const allowedNextStatuses: Record<ApplicationStatus, ApplicationStatus[]> = {
    Applied: ["UnderReview", "Shortlisted", "Selected", "Rejected"],
    UnderReview: ["Shortlisted", "Selected", "Rejected"],
    Shortlisted: ["Selected", "Rejected"],
    Selected: [],
    Rejected: [],
  };
  if (!allowedNextStatuses[application.status].includes(status)) {
    throw new AppError(409, `Cannot change application status from ${application.status} to ${status}`);
  }

  application.status = status;
  application.timeline.push({ status, by: new Types.ObjectId(userId), note, at: new Date() });
  await application.save();
  await enqueueNotification({
    userId: String(application.studentId),
    type: "application",
    title: `Application ${status}`,
    body: `Your application status changed to ${status}.`,
    entityRef: { kind: "application", id: String(application._id) },
  });
  return application;
}

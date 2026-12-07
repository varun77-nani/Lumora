import { Types } from "mongoose";
import type { z } from "zod";
import { allocationSchema } from "@lumora/shared-validation";
import { Application } from "../applications/model.js";
import { CompanyProfile } from "../companies/model.js";
import { Internship } from "../internships/model.js";
import { MentorProfile } from "../mentors/model.js";
import { Allocation } from "./model.js";
import { AppError } from "../../utils/AppError.js";
import { enqueueNotification } from "../../jobs/notifications.js";
import type { Role } from "@lumora/shared-types";

type CreateAllocation = z.infer<typeof allocationSchema>;

async function companyFor(userId: string) {
  const company = await CompanyProfile.findOne({ userId }).select("_id").lean();
  if (!company) throw new AppError(404, "Company profile not found");
  return company;
}

export async function create(userId: string, input: CreateAllocation, role: "company" | "admin" = "company") {
  const company = role === "company" ? await companyFor(userId) : undefined;
  const application = await Application.findById(input.applicationId).lean();
  if (!application || application.status !== "Selected") {
    throw new AppError(422, "Only selected applications can be allocated");
  }
  const internship = await Internship.findById(application.internshipId).lean();
  if (!internship || (company && String(internship.companyId) !== String(company._id))) {
    throw new AppError(404, "Selected application not found");
  }
  const companyId = internship.companyId;
  if (!(await CompanyProfile.exists({ _id: companyId }))) {
    throw new AppError(404, "Internship company profile not found");
  }
  if (input.startDate && input.endDate && input.endDate <= input.startDate) {
    throw new AppError(422, "End date must be after start date");
  }
  if (await Allocation.exists({ applicationId: application._id })) {
    throw new AppError(409, "This application has already been allocated");
  }

  let mentorId: Types.ObjectId | undefined;
  if (input.mentorId) {
    const mentor = await MentorProfile.findOne({
      userId: input.mentorId,
      companyId,
    }).select("userId").lean();
    if (!mentor) throw new AppError(422, "Mentor must belong to your company");
    mentorId = new Types.ObjectId(input.mentorId);
  }

  const allocation = await Allocation.create({
    applicationId: application._id,
    internshipId: internship._id,
    studentId: application.studentId,
    companyId,
    mentorId,
    startDate: input.startDate,
    endDate: input.endDate,
  });
  await enqueueNotification({
    userId: String(application.studentId),
    type: "system",
    title: "Internship allocation confirmed",
    body: `You have been allocated to ${internship.title}.`,
    entityRef: { kind: "allocation", id: String(allocation._id) },
  });
  if (mentorId) {
    await enqueueNotification({
      userId: String(mentorId),
      type: "system",
      title: "New intern assigned",
      body: `A new intern has been assigned to your mentorship.`,
      entityRef: { kind: "allocation", id: String(allocation._id) },
    });
  }
  return allocation;
}

export async function listSelectedForAdmin() {
  const allocatedIds = await Allocation.distinct("applicationId");
  return Application.find({ status: "Selected", _id: { $nin: allocatedIds } })
    .populate("studentId", "name email")
    .populate({ path: "internshipId", select: "title companyId", populate: { path: "companyId", select: "companyName" } })
    .sort({ createdAt: -1 })
    .lean();
}

export async function assignMentor(
  userId: string,
  allocationId: string,
  mentorId: string | null,
) {
  const company = await companyFor(userId);
  if (mentorId) {
    const mentor = await MentorProfile.findOne({
      userId: mentorId,
      companyId: company._id,
    }).select("_id");
    if (!mentor) throw new AppError(422, "Mentor must belong to your company");
  }

  const allocation = await Allocation.findOneAndUpdate(
    { _id: allocationId, companyId: company._id, status: "active" },
    mentorId ? { $set: { mentorId } } : { $unset: { mentorId: 1 } },
    { new: true, runValidators: true },
  );
  if (!allocation) throw new AppError(404, "Active allocation not found");
  if (mentorId) {
    await enqueueNotification({
      userId: mentorId,
      type: "system",
      title: "Intern assigned",
      body: "A company assigned you to an active internship allocation.",
      entityRef: { kind: "allocation", id: String(allocation._id) },
    });
  }
  return allocation;
}

export async function listForStudent(studentId: string) {
  return Allocation.find({ studentId })
    .populate("internshipId", "title domain")
    .populate("mentorId", "name email")
    .sort({ createdAt: -1 })
    .lean();
}

export async function listForMentor(mentorId: string) {
  return Allocation.find({ mentorId })
    .populate("studentId", "name email")
    .populate("internshipId", "title domain")
    .sort({ createdAt: -1 })
    .lean();
}

export async function listForCompany(userId: string) {
  const company = await companyFor(userId);
  return Allocation.find({ companyId: company._id })
    .populate("studentId", "name email")
    .populate("internshipId", "title")
    .populate("mentorId", "name")
    .sort({ createdAt: -1 })
    .lean();
}

export async function updateStatus(
  userId: string,
  role: Role,
  allocationId: string,
  status: "completed" | "terminated",
) {
  const filter: Record<string, unknown> = { _id: allocationId, status: "active" };
  if (role === "company") {
    const company = await companyFor(userId);
    filter.companyId = company._id;
  }
  const update: Record<string, unknown> = { status };
  if (status === "completed") update.endDate = new Date();
  const allocation = await Allocation.findOneAndUpdate(
    filter,
    { $set: update },
    { new: true, runValidators: true },
  );
  if (!allocation) throw new AppError(404, "Active allocation not found");
  return allocation;
}

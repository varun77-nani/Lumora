import { Types } from "mongoose";
import { Allocation } from "../allocations/model.js";
import { Attendance } from "./model.js";
import { CompanyProfile } from "../companies/model.js";
import { AppError } from "../../utils/AppError.js";

function utcDayStart(date = new Date()): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

async function ownedActiveAllocation(studentId: string, allocationId: string) {
  const allocation = await Allocation.findOne({
    _id: allocationId,
    studentId,
    status: "active",
  }).select("_id studentId");
  if (!allocation) throw new AppError(404, "Active allocation not found");
  return allocation;
}

export async function checkIn(studentId: string, allocationId: string) {
  const allocation = await ownedActiveAllocation(studentId, allocationId);
  const date = utcDayStart();
  const existing = await Attendance.findOne({ allocationId: allocation._id, date });
  if (existing?.checkIn) throw new AppError(409, "Already checked in today");

  return Attendance.findOneAndUpdate(
    { allocationId: allocation._id, date },
    {
      $set: { checkIn: new Date(), status: "present" },
      $setOnInsert: { studentId: allocation.studentId },
    },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  );
}

export async function checkOut(studentId: string, allocationId: string) {
  const allocation = await ownedActiveAllocation(studentId, allocationId);
  const attendance = await Attendance.findOne({ allocationId: allocation._id, date: utcDayStart() });
  if (!attendance?.checkIn) throw new AppError(422, "Check in before checking out");
  if (attendance.checkOut) throw new AppError(409, "Already checked out today");

  attendance.checkOut = new Date();
  attendance.hoursWorked = Number(((attendance.checkOut.getTime() - attendance.checkIn.getTime()) / 3_600_000).toFixed(2));
  await attendance.save();
  return attendance;
}

export async function markByMentor(
  mentorId: string,
  allocationId: string,
  status: "present" | "absent" | "leave" | "half-day",
  dateValue?: string,
) {
  const allocation = await Allocation.findOne({
    _id: allocationId,
    mentorId,
    status: "active",
  }).select("_id studentId");
  if (!allocation) throw new AppError(404, "Active allocation assigned to this mentor not found");

  const date = dateValue ? utcDayStart(new Date(`${dateValue}T00:00:00Z`)) : utcDayStart();
  if (Number.isNaN(date.getTime())) throw new AppError(422, "Invalid attendance date");
  return Attendance.findOneAndUpdate(
    { allocationId: allocation._id, date },
    { $set: { status }, $setOnInsert: { studentId: allocation.studentId } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  );
}

export async function listForAllocation(
  allocationId: string,
  user: { id: string; role: string },
) {
  const allocation = await Allocation.findById(allocationId).lean();
  if (!allocation) throw new AppError(404, "Allocation not found");

  let allowed = String(allocation.studentId) === user.id || String(allocation.mentorId) === user.id;
  if (user.role === "company") {
    const company = await CompanyProfile.findOne({ userId: user.id }).select("_id").lean();
    allowed = Boolean(company && String(company._id) === String(allocation.companyId));
  }
  if (!allowed) throw new AppError(403, "You cannot view attendance for this allocation");

  return Attendance.find({ allocationId: new Types.ObjectId(allocationId) })
    .sort({ date: -1 })
    .lean();
}

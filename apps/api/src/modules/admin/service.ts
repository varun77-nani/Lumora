import { CompanyProfile } from "../companies/model.js";
import { MentorProfile } from "../mentors/model.js";
import { User } from "../users/model.js";
import { AppError } from "../../utils/AppError.js";

export async function listUsers(options: {
  role?: string;
  status?: string;
  limit: number;
  skip: number;
}) {
  return User.find({
    ...(options.role ? { role: options.role } : {}),
    ...(options.status ? { status: options.status } : {}),
  })
    .select("_id name email role status isVerified createdAt")
    .sort({ createdAt: -1 })
    .skip(options.skip)
    .limit(options.limit)
    .lean();
}

export async function updateUserStatus(
  actingAdminId: string,
  userId: string,
  status: "active" | "suspended",
) {
  if (actingAdminId === userId) {
    throw new AppError(422, "You cannot change your own account status");
  }
  const target = await User.findById(userId).select("_id role +refreshTokenVersion");
  if (!target) throw new AppError(404, "User not found");
  if (target.role === "admin") {
    throw new AppError(422, "Administrator account status cannot be changed here");
  }
  target.status = status;
  target.refreshTokenVersion += 1;
  await target.save();
  return {
    _id: String(target._id),
    status: target.status,
  };
}

export async function listCompanies(limit: number, skip: number) {
  return CompanyProfile.find()
    .populate("userId", "name email status")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean();
}

export async function updateCompanyVerification(
  companyId: string,
  verificationStatus: "pending" | "verified" | "rejected",
) {
  const company = await CompanyProfile.findByIdAndUpdate(
    companyId,
    { $set: { verificationStatus } },
    { new: true, runValidators: true },
  ).lean();
  if (!company) throw new AppError(404, "Company not found");
  return company;
}

export async function listMentors(limit: number, skip: number) {
  return MentorProfile.find()
    .populate("userId", "name email status")
    .populate("companyId", "companyName")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean();
}

export async function assignMentorCompany(userId: string, companyId: string | null) {
  const mentor = await User.findOne({ _id: userId, role: "mentor" }).select("_id");
  if (!mentor) throw new AppError(404, "Mentor not found");
  if (companyId && !(await CompanyProfile.exists({ _id: companyId }))) {
    throw new AppError(404, "Company not found");
  }

  const update = companyId
    ? { $set: { companyId } }
    : { $unset: { companyId: 1 } };
  const profile = await MentorProfile.findOneAndUpdate(
    { userId },
    update,
    { new: true, runValidators: true },
  ).lean();
  if (!profile) throw new AppError(404, "Mentor profile not found");
  return profile;
}

import mongoose, { Types } from "mongoose";
import type {
  AdminRoleRequest,
  PublicRole,
  Role,
  RoleAuditInfo,
  RoleRequestInfo,
  RoleRequestStatus,
} from "@lumora/shared-types";
import { CompanyProfile } from "../companies/model.js";
import { MentorProfile } from "../mentors/model.js";
import { RoleAssignmentAudit } from "../users/role-audit.model.js";
import { RoleRequest } from "../users/role-request.model.js";
import { ensureRoleProfile } from "../users/role-profile.service.js";
import { approvedRolesFor } from "../users/roles.js";
import { User } from "../users/model.js";
import { AppError } from "../../utils/AppError.js";
import { Internship } from "../internships/model.js";
import { Application } from "../applications/model.js";
import { Allocation } from "../allocations/model.js";

export async function listUsers(options: {
  role?: string;
  status?: string;
  search?: string;
  limit: number;
  skip: number;
}) {
  const filter: Record<string, unknown> = {
    ...(options.status ? { status: options.status } : {}),
  };
  if (options.role) {
    filter.$or = [
      { roles: options.role },
      { roles: { $exists: false }, role: options.role },
    ];
  }
  if (options.search) {
    const escaped = options.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$and = [{ $or: [
      { name: { $regex: escaped, $options: "i" } },
      { email: { $regex: escaped, $options: "i" } },
    ] }];
  }
  const users = await User.find(filter)
    .select("_id name email role roles status isVerified createdAt")
    .sort({ createdAt: -1 })
    .skip(options.skip)
    .limit(options.limit)
    .lean();
  return users.map((user) => ({ ...user, roles: approvedRolesFor(user) }));
}

export async function updateUserStatus(
  actingAdminId: string,
  userId: string,
  status: "active" | "suspended",
) {
  if (actingAdminId === userId) {
    throw new AppError(422, "You cannot change your own account status");
  }
  const target = await User.findById(userId).select("_id role roles +refreshTokenVersion");
  if (!target) throw new AppError(404, "User not found");
  if (approvedRolesFor(target).includes("admin")) {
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

export async function listInternships(limit: number, skip: number) {
  return Internship.find()
    .populate("companyId", "companyName verificationStatus")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean();
}

export async function updateInternshipStatus(
  internshipId: string,
  status: "draft" | "published" | "closed",
) {
  const internship = await Internship.findByIdAndUpdate(
    internshipId,
    { $set: { status } },
    { new: true, runValidators: true },
  ).lean();
  if (!internship) throw new AppError(404, "Internship not found");
  return internship;
}

export async function listApplications(limit: number, skip: number) {
  return Application.find()
    .populate("studentId", "name email")
    .populate("internshipId", "title status")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean();
}

export async function listAllocations(limit: number, skip: number) {
  return Allocation.find()
    .populate("studentId", "name email")
    .populate("mentorId", "name email")
    .populate("internshipId", "title")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean();
}

export async function updateAllocationStatus(
  allocationId: string,
  status: "active" | "completed" | "terminated",
) {
  const update: Record<string, unknown> = { status };
  if (status === "completed") update.endDate = new Date();
  const allocation = await Allocation.findByIdAndUpdate(
    allocationId,
    { $set: update },
    { new: true, runValidators: true },
  ).lean();
  if (!allocation) throw new AppError(404, "Allocation not found");
  return allocation;
}

export async function assignMentorCompany(userId: string, companyId: string | null) {
  const mentor = await User.findById(userId).select("_id role roles");
  if (!mentor || !approvedRolesFor(mentor).includes("mentor")) {
    throw new AppError(404, "Mentor not found");
  }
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

export async function listRoleRequests(
  status: RoleRequestStatus,
  limit: number,
  skip: number,
): Promise<AdminRoleRequest[]> {
  const requests = await RoleRequest.find({ status })
    .populate<{ userId: { _id: Types.ObjectId; name: string; email: string } | null }>(
      "userId",
      "name email",
    )
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean();
  return requests.flatMap((request) => {
    const user = request.userId;
    if (!user) return [];
    return [{
      id: String(request._id),
      role: request.role,
      status: request.status,
      reason: request.reason,
      reviewNote: request.reviewNote,
      createdAt: request.createdAt.toISOString(),
      reviewedAt: request.reviewedAt?.toISOString(),
      user: { id: String(user._id), name: user.name, email: user.email },
    }];
  });
}

export async function reviewRoleRequest(
  actingAdminId: string,
  requestId: string,
  decision: "approved" | "rejected",
  reviewNote?: string,
): Promise<RoleRequestInfo> {
  const session = await mongoose.startSession();
  let result: RoleRequestInfo | undefined;
  try {
    await session.withTransaction(async () => {
      const request = await RoleRequest.findOne({ _id: requestId, status: "pending" }).session(session);
      if (!request) throw new AppError(404, "Pending role request not found");
      const user = await User.findById(request.userId)
        .select("_id name role roles status +refreshTokenVersion")
        .session(session);
      if (!user || user.status !== "active") {
        throw new AppError(409, "The requesting account is unavailable");
      }

      if (decision === "approved") {
        const currentRoles = approvedRolesFor(user);
        if (currentRoles.includes(request.role)) {
          throw new AppError(409, "This role is already approved for the user");
        }
        await ensureRoleProfile(user._id, user.name, request.role, session);
        user.roles = [...currentRoles, request.role];
        user.refreshTokenVersion += 1;
        await user.save({ session });
        await RoleAssignmentAudit.create([{
          userId: user._id,
          role: request.role,
          action: "granted",
          actorId: new Types.ObjectId(actingAdminId),
          source: "role-request",
          reason: reviewNote,
        }], { session });
      }

      request.status = decision;
      request.reviewedBy = new Types.ObjectId(actingAdminId);
      request.reviewedAt = new Date();
      request.reviewNote = reviewNote || undefined;
      await request.save({ session });
      result = {
        id: String(request._id),
        role: request.role,
        status: request.status,
        reason: request.reason,
        reviewNote: request.reviewNote,
        createdAt: request.createdAt.toISOString(),
        reviewedAt: request.reviewedAt.toISOString(),
      };
    });
  } finally {
    await session.endSession();
  }
  if (!result) throw new AppError(500, "Role request review did not complete");
  return result;
}

export async function revokeUserRole(
  actingAdminId: string,
  userId: string,
  role: PublicRole,
  reason: string,
): Promise<{ userId: string; roles: Role[] }> {
  if (actingAdminId === userId) {
    throw new AppError(422, "You cannot revoke a role from your own account");
  }

  const session = await mongoose.startSession();
  let result: { userId: string; roles: Role[] } | undefined;
  try {
    await session.withTransaction(async () => {
      const user = await User.findById(userId)
        .select("_id role roles status +refreshTokenVersion")
        .session(session);
      if (!user) throw new AppError(404, "User not found");
      const currentRoles = approvedRolesFor(user);
      if (!currentRoles.includes(role)) throw new AppError(404, "Approved role not found");

      const remainingRoles = currentRoles.filter((approvedRole) => approvedRole !== role);
      if (remainingRoles.length === 0) {
        throw new AppError(422, "The account must retain at least one approved role");
      }
      user.roles = remainingRoles;
      if (user.role === role) user.role = remainingRoles[0];
      user.refreshTokenVersion += 1;
      await user.save({ session });
      await RoleAssignmentAudit.create([{
        userId: user._id,
        role,
        action: "revoked",
        actorId: new Types.ObjectId(actingAdminId),
        source: "admin-revocation",
        reason,
      }], { session });
      result = { userId: String(user._id), roles: remainingRoles };
    });
  } finally {
    await session.endSession();
  }
  if (!result) throw new AppError(500, "Role revocation did not complete");
  return result;
}

export async function listRoleAudit(userId: string): Promise<RoleAuditInfo[]> {
  if (!(await User.exists({ _id: userId }))) throw new AppError(404, "User not found");
  const entries = await RoleAssignmentAudit.find({ userId }).sort({ createdAt: -1 }).limit(200).lean();
  return entries.map((entry) => ({
    id: String(entry._id),
    userId: String(entry.userId),
    role: entry.role,
    action: entry.action,
    actorId: String(entry.actorId),
    source: entry.source,
    reason: entry.reason,
    createdAt: entry.createdAt.toISOString(),
  }));
}

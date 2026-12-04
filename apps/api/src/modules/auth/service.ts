import bcrypt from "bcryptjs";
import jwt, { type JwtPayload } from "jsonwebtoken";
import type { AuthUser, PublicRole, Role, RoleRequestInfo } from "@lumora/shared-types";
import type { z } from "zod";
import { loginSchema, registerSchema } from "@lumora/shared-validation";
import { config } from "../../config/env.js";
import { RoleAssignmentAudit } from "../users/role-audit.model.js";
import { RoleRequest, type RoleRequestDocument } from "../users/role-request.model.js";
import { ensureRoleProfile } from "../users/role-profile.service.js";
import { approvedRolesFor, resolveActiveRole } from "../users/roles.js";
import { User } from "../users/model.js";
import { AppError } from "../../utils/AppError.js";

type RegisterInput = z.infer<typeof registerSchema>;
type LoginInput = z.infer<typeof loginSchema>;

const accessTtl = "15m";
const refreshTtl = "7d";

function publicUser(
  user: {
    _id: unknown;
    name: string;
    email: string;
    role: Role;
    roles?: Role[];
    isVerified: boolean;
  },
  activeRole: Role,
): AuthUser {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: activeRole,
    roles: approvedRolesFor(user),
    isVerified: user.isVerified,
  };
}

function signAccessToken(userId: string, role: Role): string {
  return jwt.sign(
    { sub: userId, role },
    config.LUMORA_JWT_ACCESS_SECRET,
    { expiresIn: accessTtl },
  );
}

function signRefreshToken(userId: string, refreshTokenVersion: number, role: Role): string {
  return jwt.sign(
    { sub: userId, ver: refreshTokenVersion, role },
    config.LUMORA_JWT_REFRESH_SECRET,
    { expiresIn: refreshTtl },
  );
}

function roleRequestInfo(request: RoleRequestDocument): RoleRequestInfo {
  return {
    id: String(request._id),
    role: request.role,
    status: request.status,
    reason: request.reason,
    reviewNote: request.reviewNote,
    createdAt: request.createdAt.toISOString(),
    reviewedAt: request.reviewedAt?.toISOString(),
  };
}

export async function register(input: RegisterInput) {
  const user = new User({
    name: input.name,
    email: input.email,
    passwordHash: await bcrypt.hash(input.password, 12),
    role: "student",
    roles: ["student"],
  });
  await user.save();
  await ensureRoleProfile(user._id, user.name, "student");
  await RoleAssignmentAudit.create({
    userId: user._id,
    role: "student",
    action: "granted",
    actorId: user._id,
    source: "registration",
    reason: "Initial role granted at registration",
  });
  if (input.role !== "student") {
    await RoleRequest.create({
      userId: user._id,
      role: input.role,
      status: "pending",
    });
  }

  const userId = String(user._id);
  const refreshToken = signRefreshToken(userId, user.refreshTokenVersion, "student");
  return {
    user: publicUser(user, "student"),
    accessToken: signAccessToken(userId, "student"),
    refreshToken,
  };
}

export async function login(input: LoginInput) {
  const user = await User.findOne({ email: input.email })
    .select("+passwordHash +refreshTokenVersion");
  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw new AppError(401, "Invalid email or password");
  }
  if (user.status !== "active") {
    throw new AppError(403, "Account is suspended");
  }

  const activeRole = resolveActiveRole(user);
  if (!activeRole) throw new AppError(403, "This account has no approved role");
  const userId = String(user._id);
  const refreshToken = signRefreshToken(userId, user.refreshTokenVersion, activeRole);
  return {
    user: publicUser(user, activeRole),
    accessToken: signAccessToken(userId, activeRole),
    refreshToken,
  };
}

export async function refresh(token: string | undefined) {
  if (!token) throw new AppError(401, "Refresh token is missing");

  let payload: JwtPayload;
  try {
    const verified = jwt.verify(token, config.LUMORA_JWT_REFRESH_SECRET);
    if (typeof verified === "string") throw new Error("Invalid refresh token");
    payload = verified;
  } catch {
    throw new AppError(401, "Invalid or expired refresh token");
  }

  if (typeof payload.sub !== "string" || typeof payload.ver !== "number") {
    throw new AppError(401, "Invalid refresh token");
  }

  const user = await User.findById(payload.sub).select("+refreshTokenVersion");
  if (!user || user.status !== "active" || user.refreshTokenVersion !== payload.ver) {
    throw new AppError(401, "Refresh token has been revoked");
  }

  const activeRole = resolveActiveRole(user, payload.role);
  if (!activeRole) throw new AppError(401, "Refresh token role is no longer approved");
  user.refreshTokenVersion += 1;
  await user.save();
  const userId = String(user._id);
  return {
    user: publicUser(user, activeRole),
    accessToken: signAccessToken(userId, activeRole),
    refreshToken: signRefreshToken(userId, user.refreshTokenVersion, activeRole),
  };
}

export async function switchRole(userId: string, role: Role) {
  const user = await User.findById(userId).select("+refreshTokenVersion");
  if (!user || user.status !== "active") throw new AppError(403, "Account unavailable");
  const activeRole = resolveActiveRole(user, role);
  if (!activeRole) throw new AppError(403, "This role has not been approved for your account");

  user.refreshTokenVersion += 1;
  await user.save();
  return {
    user: publicUser(user, activeRole),
    accessToken: signAccessToken(userId, activeRole),
    refreshToken: signRefreshToken(userId, user.refreshTokenVersion, activeRole),
  };
}

export async function requestRole(userId: string, role: PublicRole, reason?: string) {
  const user = await User.findById(userId).select("role roles status");
  if (!user || user.status !== "active") throw new AppError(403, "Account unavailable");
  if (approvedRolesFor(user).includes(role)) {
    throw new AppError(409, "This role is already approved for your account");
  }
  try {
    const request = await RoleRequest.create({ userId, role, reason, status: "pending" });
    return roleRequestInfo(request);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      throw new AppError(409, "A request for this role is already pending");
    }
    throw error;
  }
}

export async function listRoleRequests(userId: string): Promise<RoleRequestInfo[]> {
  const requests = await RoleRequest.find({ userId }).sort({ createdAt: -1 }).lean();
  return requests.map((request) => ({
    id: String(request._id),
    role: request.role,
    status: request.status,
    reason: request.reason,
    reviewNote: request.reviewNote,
    createdAt: request.createdAt.toISOString(),
    reviewedAt: request.reviewedAt?.toISOString(),
  }));
}

export async function getCurrentUser(userId: string, activeRole: Role): Promise<AuthUser> {
  const user = await User.findById(userId)
    .select("_id name email role roles isVerified status")
    .lean();
  if (!user || user.status !== "active") throw new AppError(401, "Account unavailable");
  if (!resolveActiveRole(user, activeRole)) {
    throw new AppError(403, "This role has not been approved for your account");
  }
  return publicUser(user, activeRole);
}

export async function logout(userId: string): Promise<void> {
  await User.updateOne({ _id: userId }, { $inc: { refreshTokenVersion: 1 } });
}

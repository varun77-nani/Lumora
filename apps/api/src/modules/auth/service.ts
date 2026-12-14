import bcrypt from "bcryptjs";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { CURRENT_TERMS_VERSION, type AuthUser, type PublicRole, type Role, type RoleRequestInfo } from "@lumora/shared-types";
import type { z } from "zod";
import {
  loginSchema,
  registerSchema,
  twoFactorDisableSchema,
  twoFactorEnrollmentSchema,
} from "@lumora/shared-validation";
import { config } from "../../config/env.js";
import { RoleAssignmentAudit } from "../users/role-audit.model.js";
import { RoleRequest, type RoleRequestDocument } from "../users/role-request.model.js";
import { ensureRoleProfile } from "../users/role-profile.service.js";
import { approvedRolesFor, resolveActiveRole } from "../users/roles.js";
import { User, type UserDocument } from "../users/model.js";
import { AppError } from "../../utils/AppError.js";
import QRCode from "qrcode";
import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpSecret,
  getTotpUri,
  verifyTotpCode,
} from "./totp.js";
import { getFirebaseAdminAuth } from "./firebase-admin.js";

type RegisterInput = z.infer<typeof registerSchema>;
type LoginInput = z.infer<typeof loginSchema>;
type TwoFactorIdentity = z.infer<typeof twoFactorEnrollmentSchema>;
type TwoFactorDisableInput = z.infer<typeof twoFactorDisableSchema>;

interface AuthSession {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

type LoginResult = AuthSession | {
  twoFactorRequired: true;
  challengeToken: string;
} | {
  termsAcceptanceRequired: true;
};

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

function signAccessToken(userId: string, role: Role, credentialVersion: number): string {
  return jwt.sign(
    { sub: userId, role, cv: credentialVersion },
    config.LUMORA_JWT_ACCESS_SECRET,
    { expiresIn: accessTtl },
  );
}

function signRefreshToken(userId: string, refreshTokenVersion: number, role: Role, credentialVersion: number): string {
  return jwt.sign(
    { sub: userId, ver: refreshTokenVersion, role, cv: credentialVersion },
    config.LUMORA_JWT_REFRESH_SECRET,
    { expiresIn: refreshTtl },
  );
}

function authenticatedSession(
  user: UserDocument,
  refreshTokenVersion = user.refreshTokenVersion,
  requestedRole?: Role,
): AuthSession {
  const activeRole = resolveActiveRole(user, requestedRole);
  if (!activeRole) throw new AppError(403, "This account has no approved role");
  const userId = String(user._id);
  const credentialVersion = user.credentialVersion ?? 0;
  return {
    user: publicUser(user, activeRole),
    accessToken: signAccessToken(userId, activeRole, credentialVersion),
    refreshToken: signRefreshToken(userId, refreshTokenVersion, activeRole, credentialVersion),
  };
}

function loginChallenge(user: UserDocument): LoginResult {
  if (user.twoFactorEnabled) {
    if (!user.twoFactorSecret) {
      throw new AppError(403, "Authenticator configuration unavailable; contact an administrator");
    }
    return {
      twoFactorRequired: true as const,
      challengeToken: jwt.sign(
        { sub: String(user._id), purpose: "totp-login", cv: user.credentialVersion ?? 0 },
        config.LUMORA_JWT_ACCESS_SECRET,
        { expiresIn: "5m" },
      ),
    };
  }

  return authenticatedSession(user);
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
  if (input.termsVersion !== CURRENT_TERMS_VERSION) {
    throw new AppError(400, "Accept the current Terms and Conditions to create an account");
  }
  const user = new User({
    name: input.name,
    email: input.email,
    passwordHash: await bcrypt.hash(input.password, 12),
    role: "student",
    roles: ["student"],
    termsAcceptance: { version: CURRENT_TERMS_VERSION, acceptedAt: new Date() },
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

  return { created: true as const };
}

export async function login(input: LoginInput) {
  const user = await User.findOne({ email: input.email.toLowerCase() })
    .select("+passwordHash +twoFactorSecret +refreshTokenVersion +credentialVersion");
  if (!user?.passwordHash || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw new AppError(401, "Invalid email or password");
  }
  if (user.status !== "active") throw new AppError(403, "Account is suspended");
  return loginChallenge(user);
}

export async function provisionGoogleUser(email: string, name?: string, termsVersion?: string): Promise<UserDocument | null> {
  const normalizedEmail = email.toLowerCase();
  const existingUser = await User.findOne({ email: normalizedEmail })
    .select("+twoFactorSecret +refreshTokenVersion +credentialVersion");
  if (existingUser) return existingUser;
  if (termsVersion !== CURRENT_TERMS_VERSION) return null;

  const googleUser = new User({
    name: name?.trim() || normalizedEmail.split("@")[0],
    email: normalizedEmail,
    role: "student",
    roles: ["student"],
    isVerified: true,
    termsAcceptance: { version: CURRENT_TERMS_VERSION, acceptedAt: new Date() },
  });
  try {
    await googleUser.save();
  } catch (error) {
    if (
      typeof error !== "object"
      || error === null
      || !("code" in error)
      || error.code !== 11000
    ) {
      throw error;
    }
    const concurrentUser = await User.findOne({ email: normalizedEmail })
      .select("+twoFactorSecret +refreshTokenVersion +credentialVersion");
    if (!concurrentUser) throw error;
    return concurrentUser;
  }

  await ensureRoleProfile(googleUser._id, googleUser.name, "student");
  await RoleAssignmentAudit.create({
    userId: googleUser._id,
    role: "student",
    action: "granted",
    actorId: googleUser._id,
    source: "google-signin",
    reason: "Initial role granted at Google sign-in",
  });
  const createdUser = await User.findById(googleUser._id)
    .select("+twoFactorSecret +refreshTokenVersion +credentialVersion");
  if (!createdUser) throw new AppError(500, "Google account could not be loaded");
  return createdUser;
}

export async function loginWithGoogle(idToken: string, termsVersion?: string) {
  const firebaseAuth = getFirebaseAdminAuth();
  let identity: Awaited<ReturnType<typeof firebaseAuth.verifyIdToken>>;
  try {
    identity = await firebaseAuth.verifyIdToken(idToken);
  } catch {
    throw new AppError(401, "Google sign-in could not be verified");
  }
  if (
    identity.firebase?.sign_in_provider !== "google.com"
    || !identity.email
    || identity.email_verified !== true
  ) {
    throw new AppError(401, "Use a Google account with a verified email address");
  }

  const user = await provisionGoogleUser(identity.email, identity.name, termsVersion);
  if (!user) return { termsAcceptanceRequired: true as const };
  if (user.status !== "active") throw new AppError(403, "Account is suspended");
  return loginChallenge(user);
}

export async function completeTwoFactorLogin(challengeToken: string, code: string) {
  let payload: JwtPayload;
  try {
    const verified = jwt.verify(challengeToken, config.LUMORA_JWT_ACCESS_SECRET);
    if (typeof verified === "string") throw new Error("Invalid challenge");
    payload = verified;
  } catch {
    throw new AppError(401, "Invalid or expired two-factor challenge");
  }
  if (typeof payload.sub !== "string" || payload.purpose !== "totp-login") {
    throw new AppError(401, "Invalid or expired two-factor challenge");
  }

  const user = await User.findById(payload.sub)
    .select("+twoFactorSecret +refreshTokenVersion +twoFactorLastUsedCounter +credentialVersion");
  if (!user || user.status !== "active" || !user.twoFactorEnabled || !user.twoFactorSecret ||
    (payload.cv ?? 0) !== (user.credentialVersion ?? 0)) {
    throw new AppError(401, "Invalid or expired two-factor challenge");
  }
  const counter = verifyTotpCode(decryptTotpSecret(user.twoFactorSecret), code);
  if (counter === null) throw new AppError(401, "Invalid authentication code");

  const consumed = await User.updateOne(
    {
      _id: user._id,
      twoFactorEnabled: true,
      twoFactorSecret: user.twoFactorSecret,
      ...(user.credentialVersion ? { credentialVersion: user.credentialVersion } : {
        $and: [{ $or: [{ credentialVersion: 0 }, { credentialVersion: { $exists: false } }] }],
      }),
      $or: [
        { twoFactorLastUsedCounter: { $lt: counter } },
        { twoFactorLastUsedCounter: { $exists: false } },
      ],
    },
    { $set: { twoFactorLastUsedCounter: counter } },
  );
  if (consumed.modifiedCount !== 1) {
    throw new AppError(401, "Authentication code has already been used");
  }

  const activeRole = resolveActiveRole(user);
  if (!activeRole) throw new AppError(403, "This account has no approved role");
  const userId = String(user._id);
  return {
    user: publicUser(user, activeRole),
    accessToken: signAccessToken(userId, activeRole, user.credentialVersion ?? 0),
    refreshToken: signRefreshToken(userId, user.refreshTokenVersion, activeRole, user.credentialVersion ?? 0),
  };
}

export async function getTwoFactorStatus(userId: string): Promise<{ enabled: boolean }> {
  const user = await User.findById(userId).select("twoFactorEnabled").lean();
  if (!user) throw new AppError(404, "Account not found");
  return { enabled: user.twoFactorEnabled };
}

async function verifyIdentity(user: UserDocument, input: TwoFactorIdentity): Promise<void> {
  if (Boolean(input.password) === Boolean(input.idToken)) {
    throw new AppError(400, "Provide exactly one identity verification method");
  }
  if (input.password) {
    if (!user.passwordHash || !(await bcrypt.compare(input.password, user.passwordHash))) {
      throw new AppError(401, "Identity verification failed");
    }
    return;
  }

  const firebaseAuth = getFirebaseAdminAuth();
  const idToken = input.idToken;
  if (!idToken) throw new AppError(400, "Provide exactly one identity verification method");
  let identity: Awaited<ReturnType<typeof firebaseAuth.verifyIdToken>>;
  try {
    identity = await firebaseAuth.verifyIdToken(idToken, true);
  } catch {
    throw new AppError(401, "Google identity verification failed");
  }
  const now = Math.floor(Date.now() / 1000);
  if (
    identity.firebase?.sign_in_provider !== "google.com"
    || !identity.email
    || identity.email.toLowerCase() !== user.email.toLowerCase()
    || identity.email_verified !== true
    || now - identity.auth_time > 5 * 60
    || identity.auth_time > now + 60
  ) {
    throw new AppError(401, "Reauthenticate with the Google account linked to this Lumora profile");
  }
}

export async function beginTwoFactorEnrollment(userId: string, input: TwoFactorIdentity) {
  const user = await User.findById(userId).select("+passwordHash");
  if (!user || user.status !== "active") throw new AppError(401, "Account unavailable");
  if (user.twoFactorEnabled) throw new AppError(409, "Two-factor authentication is already enabled");
  await verifyIdentity(user, input);

  const secret = generateTotpSecret();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  user.set({
    twoFactorPendingSecret: encryptTotpSecret(secret),
    twoFactorPendingExpiresAt: expiresAt,
  });
  await user.save();
  const qrCodeDataUrl = await QRCode.toDataURL(getTotpUri(secret, user.email), { width: 220, margin: 1 });
  return { secret, qrCodeDataUrl, expiresAt: expiresAt.toISOString() };
}

export async function completeTwoFactorEnrollment(userId: string, activeRole: Role, code: string) {
  const user = await User.findById(userId)
    .select("+refreshTokenVersion +twoFactorPendingSecret +twoFactorPendingExpiresAt +twoFactorLastUsedCounter");
  if (
    !user ||
    user.status !== "active" ||
    user.twoFactorEnabled ||
    !user.twoFactorPendingSecret ||
    !user.twoFactorPendingExpiresAt ||
    user.twoFactorPendingExpiresAt.getTime() < Date.now()
  ) {
    throw new AppError(400, "Start two-factor setup again; the setup has expired");
  }
  const counter = verifyTotpCode(decryptTotpSecret(user.twoFactorPendingSecret), code);
  if (counter === null) throw new AppError(400, "Invalid authentication code");

  const enabled = await User.updateOne(
    {
      _id: user._id,
      twoFactorEnabled: false,
      twoFactorPendingSecret: user.twoFactorPendingSecret,
      twoFactorPendingExpiresAt: { $gt: new Date() },
    },
    {
      $set: {
        twoFactorEnabled: true,
        twoFactorSecret: user.twoFactorPendingSecret,
        twoFactorLastUsedCounter: counter,
      },
      $unset: {
        twoFactorPendingSecret: 1,
        twoFactorPendingExpiresAt: 1,
      },
      $inc: { refreshTokenVersion: 1 },
    },
  );
  if (enabled.modifiedCount !== 1) {
    throw new AppError(401, "Authenticator setup has expired or was already completed");
  }

  const refreshTokenVersion = (user.refreshTokenVersion ?? 0) + 1;
  return {
    enabled: true as const,
    ...authenticatedSession(user, refreshTokenVersion, activeRole),
  };
}

export async function disableTwoFactor(
  userId: string,
  activeRole: Role,
  input: TwoFactorDisableInput,
) {
  const user = await User.findById(userId)
    .select("+passwordHash +twoFactorSecret +refreshTokenVersion +twoFactorLastUsedCounter");
  if (!user || user.status !== "active") throw new AppError(401, "Account unavailable");
  if (!user.twoFactorEnabled || !user.twoFactorSecret) {
    throw new AppError(409, "Two-factor authentication is already disabled");
  }
  await verifyIdentity(user, input);

  const counter = verifyTotpCode(decryptTotpSecret(user.twoFactorSecret), input.code);
  if (counter === null) throw new AppError(401, "Invalid authentication code");

  const disabled = await User.updateOne(
    {
      _id: user._id,
      status: "active",
      twoFactorEnabled: true,
      twoFactorSecret: user.twoFactorSecret,
      $or: [
        { twoFactorLastUsedCounter: { $lt: counter } },
        { twoFactorLastUsedCounter: { $exists: false } },
      ],
    },
    {
      $set: { twoFactorEnabled: false, twoFactorLastUsedCounter: counter },
      $unset: {
        twoFactorSecret: 1,
        twoFactorPendingSecret: 1,
        twoFactorPendingExpiresAt: 1,
      },
      $inc: { refreshTokenVersion: 1 },
    },
  );
  if (disabled.modifiedCount !== 1) {
    throw new AppError(401, "Authentication code has already been used");
  }

  const refreshTokenVersion = (user.refreshTokenVersion ?? 0) + 1;
  return {
    enabled: false as const,
    ...authenticatedSession(user, refreshTokenVersion, activeRole),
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

  const user = await User.findById(payload.sub).select("+refreshTokenVersion +credentialVersion");
  if (!user || user.status !== "active" || user.refreshTokenVersion !== payload.ver ||
    (payload.cv ?? 0) !== (user.credentialVersion ?? 0)) {
    throw new AppError(401, "Refresh token has been revoked");
  }
  const activeRole = resolveActiveRole(user, payload.role);
  if (!activeRole) throw new AppError(401, "Refresh token role is no longer approved");
  user.refreshTokenVersion += 1;
  await user.save();
  const userId = String(user._id);
  return {
    user: publicUser(user, activeRole),
    accessToken: signAccessToken(userId, activeRole, user.credentialVersion ?? 0),
    refreshToken: signRefreshToken(userId, user.refreshTokenVersion, activeRole, user.credentialVersion ?? 0),
  };
}

export async function switchRole(userId: string, role: Role) {
  const user = await User.findById(userId).select("+refreshTokenVersion +credentialVersion");
  if (!user || user.status !== "active") throw new AppError(403, "Account unavailable");
  const activeRole = resolveActiveRole(user, role);
  if (!activeRole) throw new AppError(403, "This role has not been approved for your account");

  user.refreshTokenVersion += 1;
  await user.save();
  return {
    user: publicUser(user, activeRole),
    accessToken: signAccessToken(userId, activeRole, user.credentialVersion ?? 0),
    refreshToken: signRefreshToken(userId, user.refreshTokenVersion, activeRole, user.credentialVersion ?? 0),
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

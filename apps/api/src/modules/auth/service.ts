import bcrypt from "bcryptjs";
import jwt, { type JwtPayload } from "jsonwebtoken";
import type { AuthUser } from "@lumora/shared-types";
import type { z } from "zod";
import { loginSchema, registerSchema } from "@lumora/shared-validation";
import { config } from "../../config/env.js";
import { CompanyProfile } from "../companies/model.js";
import { MentorProfile } from "../mentors/model.js";
import { StudentProfile } from "../students/model.js";
import { User } from "../users/model.js";
import { AppError } from "../../utils/AppError.js";

type RegisterInput = z.infer<typeof registerSchema>;
type LoginInput = z.infer<typeof loginSchema>;

const accessTtl = "15m";
const refreshTtl = "7d";

function publicUser(user: { _id: unknown; name: string; email: string; role: AuthUser["role"]; isVerified: boolean }): AuthUser {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    isVerified: user.isVerified,
  };
}

function signAccessToken(user: { _id: unknown; role: AuthUser["role"] }): string {
  return jwt.sign(
    { sub: String(user._id), role: user.role },
    config.LUMORA_JWT_ACCESS_SECRET,
    { expiresIn: accessTtl },
  );
}

function signRefreshToken(user: { _id: unknown; refreshTokenVersion: number }): string {
  return jwt.sign(
    { sub: String(user._id), ver: user.refreshTokenVersion },
    config.LUMORA_JWT_REFRESH_SECRET,
    { expiresIn: refreshTtl },
  );
}

async function createRoleProfile(userId: unknown, name: string, role: RegisterInput["role"]): Promise<void> {
  if (role === "student") {
    await StudentProfile.create({ userId });
  } else if (role === "company") {
    await CompanyProfile.create({ userId, companyName: name });
  } else if (role === "mentor") {
    await MentorProfile.create({ userId });
  }
}

export async function register(input: RegisterInput) {
  const user = new User({
    name: input.name,
    email: input.email,
    passwordHash: await bcrypt.hash(input.password, 12),
    role: input.role,
  });
  await user.save();
  await createRoleProfile(user._id, user.name, input.role);

  const refreshToken = signRefreshToken(user);
  return {
    user: publicUser(user),
    accessToken: signAccessToken(user),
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

  const refreshToken = signRefreshToken(user);
  return {
    user: publicUser(user),
    accessToken: signAccessToken(user),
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

  user.refreshTokenVersion += 1;
  await user.save();
  return {
    accessToken: signAccessToken(user),
    refreshToken: signRefreshToken(user),
  };
}

export async function logout(userId: string): Promise<void> {
  await User.updateOne({ _id: userId }, { $inc: { refreshTokenVersion: 1 } });
}

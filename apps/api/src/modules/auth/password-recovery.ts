import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import nodemailer from "nodemailer";
import { roles } from "@lumora/shared-types";
import { config } from "../../config/env.js";
import { getIO } from "../../sockets/index.js";
import { AppError } from "../../utils/AppError.js";
import { User } from "../users/model.js";

const lifetimeMs = 30 * 60 * 1000;

export function recoverySettings() {
  const { LUMORA_SMTP_HOST: host, LUMORA_SMTP_PORT: port, LUMORA_SMTP_USER: user,
    LUMORA_SMTP_PASSWORD: pass, LUMORA_SMTP_FROM: from, LUMORA_FRONTEND_URL: frontend } = config;
  const url = new URL(frontend);
  if (!host || !port || !user || !pass || !from ||
    (url.protocol !== "https:" && !(config.NODE_ENV !== "production" && url.protocol === "http:")) ||
    url.username || url.password) {
    throw new AppError(503, "Password recovery email is not configured");
  }
  return { host, port, user, pass, from, frontend: url.origin };
}

export function hashResetToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function sendPasswordRecovery(email: string): Promise<void> {
  const settings = recoverySettings();
  const user = await User.findOne({ email: email.toLowerCase(), status: "active", passwordHash: { $exists: true, $ne: null } })
    .select("_id email").lean();
  if (!user) return;
  const token = randomBytes(32).toString("hex");
  const hash = hashResetToken(token);
  const updated = await User.updateOne(
    { _id: user._id, status: "active", passwordHash: { $exists: true, $ne: null } },
    { $set: { passwordResetHash: hash, passwordResetExpiresAt: new Date(Date.now() + lifetimeMs) } },
  );
  if (!updated.matchedCount) return;
  const url = `${settings.frontend}/reset-password#${token}`;
  const transport = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.port === 465,
    requireTLS: settings.port !== 465,
    auth: { user: settings.user, pass: settings.pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  try {
    await transport.sendMail({
      from: settings.from,
      to: user.email,
      subject: "Reset your Lumora password",
      text: `Use this link within 30 minutes to reset your Lumora password:\n\n${url}\n\nIf you did not request this, ignore this email. Your Google Authenticator remains required.`,
    });
  } catch {
    await User.updateOne({ _id: user._id, passwordResetHash: hash }, {
      $unset: { passwordResetHash: 1, passwordResetExpiresAt: 1 },
    });
    throw new Error("Password recovery email could not be sent");
  } finally {
    transport.close();
  }
}

export async function resetPassword(token: string, password: string): Promise<void> {
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.findOneAndUpdate(
    {
      passwordResetHash: hashResetToken(token),
      passwordResetExpiresAt: { $gt: new Date() },
      status: "active",
      passwordHash: { $exists: true, $ne: null },
    },
    {
      $set: { passwordHash },
      $unset: { passwordResetHash: 1, passwordResetExpiresAt: 1, twoFactorPendingSecret: 1, twoFactorPendingExpiresAt: 1 },
      $inc: { refreshTokenVersion: 1, credentialVersion: 1 },
    },
    { new: true, projection: { _id: 1 } },
  ).lean();
  if (!user) throw new AppError(400, "Invalid or expired reset link");
  const io = getIO();
  if (io) {
    for (const role of roles) io.of(`/lumora/${role}`).in(`user:${user._id}`).disconnectSockets(true);
  }
}

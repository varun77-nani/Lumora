import { Router } from "express";
import rateLimit from "express-rate-limit";
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  loginSchema,
  registerSchema,
  roleRequestSchema,
  switchRoleSchema,
  twoFactorChallengeSchema,
  twoFactorDisableSchema,
  twoFactorEnrollmentSchema,
  twoFactorLoginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "@lumora/shared-validation";
import { authenticate } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./service.js";
import { recoverySettings, resetPassword, sendPasswordRecovery } from "./password-recovery.js";

export const authRouter = Router();
const cookieName = "lumora_rt";
authRouter.use((_req, res, next) => {
  res.set({
    "Cache-Control": "private, no-store, no-cache, must-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  });
  next();
});
const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
});
const recoveryIpLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
const recoveryEmailLimit = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 3, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => createHash("sha256").update(req.body.email.toLowerCase()).digest("hex"),
});
const resetLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
const twoFactorRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
});

function setRefreshCookie(res: import("express").Response, token: string): void {
  const secure = process.env.NODE_ENV === "production" || process.env.LUMORA_COOKIE_SECURE === "true";
  res.cookie(cookieName, token, {
    httpOnly: true,
    secure,
    sameSite: secure ? "none" : "lax",
    path: "/api/v1/auth",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function sendLoginResponse(
  res: import("express").Response,
  result: Awaited<ReturnType<typeof service.loginWithGoogle>>,
): void {
  if ("refreshToken" in result) {
    const { refreshToken, ...data } = result;
    setRefreshCookie(res, refreshToken);
    res.json({ success: true, data });
    return;
  }

  res.clearCookie(cookieName, { path: "/api/v1/auth" });
  res.json({ success: true, data: result });
}

authRouter.post(
  "/forgot-password",
  recoveryIpLimit,
  validateBody(forgotPasswordSchema),
  recoveryEmailLimit,
  asyncHandler(async (req, res) => {
    recoverySettings();
    res.set("Cache-Control", "no-store").json({
      success: true,
      data: { message: "If an eligible account exists, a reset link will be sent." },
    });
    void sendPasswordRecovery(req.body.email).catch(() => {
      console.error("Password recovery email delivery failed");
    });
  }),
);

authRouter.post(
  "/reset-password",
  resetLimit,
  validateBody(resetPasswordSchema),
  asyncHandler(async (req, res) => {
    await resetPassword(req.body.token, req.body.password);
    res.clearCookie(cookieName, { path: "/api/v1/auth" });
    res.set("Cache-Control", "no-store").json({ success: true, data: { reset: true } });
  }),
);

authRouter.post(
  "/register",
  authRateLimit,
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const result = await service.register(req.body);
    res.clearCookie(cookieName, { path: "/api/v1/auth" });
    res.status(201).json({ success: true, data: result });
  }),
);

authRouter.post(
  "/switch-role",
  authenticate,
  authRateLimit,
  validateBody(switchRoleSchema),
  asyncHandler(async (req, res) => {
    const result = await service.switchRole(req.user!.id, req.body.role);
    setRefreshCookie(res, result.refreshToken);
    res.json({
      success: true,
      data: { user: result.user, accessToken: result.accessToken },
    });
  }),
);

authRouter.get(
  "/role-requests",
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.listRoleRequests(req.user!.id) });
  }),
);

authRouter.post(
  "/role-requests",
  authenticate,
  authRateLimit,
  validateBody(roleRequestSchema),
  asyncHandler(async (req, res) => {
    const request = await service.requestRole(req.user!.id, req.body.role, req.body.reason);
    res.status(201).json({ success: true, data: request });
  }),
);

authRouter.post(
  "/login",
  authRateLimit,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const result = await service.login(req.body);
    sendLoginResponse(res, result);
  }),
);

authRouter.post(
  "/google",
  authRateLimit,
  validateBody(z.object({ idToken: z.string().min(1).max(8192), termsVersion: z.string().max(80).optional() })),
  asyncHandler(async (req, res) => {
    const result = await service.loginWithGoogle(req.body.idToken, req.body.termsVersion);
    sendLoginResponse(res, result);
  }),
);

authRouter.post(
  "/login/2fa",
  twoFactorRateLimit,
  authRateLimit,
  validateBody(twoFactorLoginSchema),
  asyncHandler(async (req, res) => {
    const result = await service.completeTwoFactorLogin(req.body.challengeToken, req.body.code);
    setRefreshCookie(res, result.refreshToken);
    res.json({ success: true, data: { user: result.user, accessToken: result.accessToken } });
  }),
);

authRouter.get(
  "/2fa",
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.getTwoFactorStatus(req.user!.id) });
  }),
);

authRouter.post(
  "/2fa/setup",
  authenticate,
  twoFactorRateLimit,
  validateBody(twoFactorEnrollmentSchema),
  asyncHandler(async (req, res) => {
    const enrollment = await service.beginTwoFactorEnrollment(req.user!.id, req.body);
    res.json({ success: true, data: enrollment });
  }),
);

authRouter.post(
  "/2fa/setup/complete",
  authenticate,
  twoFactorRateLimit,
  validateBody(twoFactorLoginSchema.pick({ code: true })),
  asyncHandler(async (req, res) => {
    const result = await service.completeTwoFactorEnrollment(req.user!.id, req.user!.role, req.body.code);
    const { refreshToken, ...data } = result;
    setRefreshCookie(res, refreshToken);
    res.json({ success: true, data });
  }),
);

authRouter.post(
  "/2fa/disable",
  authenticate,
  twoFactorRateLimit,
  validateBody(twoFactorDisableSchema),
  asyncHandler(async (req, res) => {
    const result = await service.disableTwoFactor(req.user!.id, req.user!.role, req.body);
    const { refreshToken, ...data } = result;
    setRefreshCookie(res, refreshToken);
    res.json({ success: true, data });
  }),
);

authRouter.post(
  "/refresh",
  authRateLimit,
  asyncHandler(async (req, res) => {
    const result = await service.refresh(req.cookies?.[cookieName]);
    setRefreshCookie(res, result.refreshToken);
    res.json({ success: true, data: { accessToken: result.accessToken } });
  }),
);

authRouter.post(
  "/logout",
  authenticate,
  asyncHandler(async (req, res) => {
    await service.logout(req.user!.id);
    res.clearCookie(cookieName, { path: "/api/v1/auth" });
    res.status(204).send();
  }),
);

authRouter.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: await service.getCurrentUser(req.user!.id, req.user!.role),
    });
  }),
);

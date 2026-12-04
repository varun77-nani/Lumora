import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  loginSchema,
  registerSchema,
  roleRequestSchema,
  switchRoleSchema,
  twoFactorCodeSchema,
  twoFactorDisableSchema,
  twoFactorLoginSchema,
  twoFactorSetupSchema,
} from "@lumora/shared-validation";
import { authenticate } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./service.js";

export const authRouter = Router();
const cookieName = "lumora_rt";
const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
});

function setRefreshCookie(res: import("express").Response, token: string): void {
  res.cookie(cookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" || process.env.LUMORA_COOKIE_SECURE === "true",
    sameSite: "lax",
    path: "/api/v1/auth",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

authRouter.post(
  "/register",
  authRateLimit,
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const result = await service.register(req.body);
    setRefreshCookie(res, result.refreshToken);
    res.status(201).json({ success: true, data: { user: result.user, accessToken: result.accessToken } });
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
    if (result.twoFactorRequired) {
      res.clearCookie(cookieName, { path: "/api/v1/auth" });
      res.json({ success: true, data: result });
      return;
    }
    setRefreshCookie(res, result.refreshToken);
    res.json({
      success: true,
      data: { user: result.user, accessToken: result.accessToken },
    });
  }),
);

authRouter.post(
  "/login/2fa",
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
  authRateLimit,
  validateBody(twoFactorSetupSchema),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.startTwoFactorSetup(req.user!.id, req.body.password) });
  }),
);

authRouter.post(
  "/2fa/enable",
  authenticate,
  authRateLimit,
  validateBody(twoFactorCodeSchema),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.enableTwoFactor(req.user!.id, req.body.code) });
  }),
);

authRouter.post(
  "/2fa/disable",
  authenticate,
  authRateLimit,
  validateBody(twoFactorDisableSchema),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: await service.disableTwoFactor(req.user!.id, req.body.password, req.body.code),
    });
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

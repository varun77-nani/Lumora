import jwt, { type JwtPayload } from "jsonwebtoken";
import type { RequestHandler } from "express";
import { roles } from "@lumora/shared-types";
import { config } from "../config/env.js";
import { User } from "../modules/users/model.js";
import { AppError } from "../utils/AppError.js";

export const authenticate: RequestHandler = async (req, _res, next) => {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) {
    next(new AppError(401, "Authentication required"));
    return;
  }

  try {
    const payload = jwt.verify(
      authorization.slice(7),
      config.LUMORA_JWT_ACCESS_SECRET,
    ) as JwtPayload;
    if (
      typeof payload.sub !== "string" ||
      typeof payload.role !== "string" ||
      !roles.includes(payload.role as (typeof roles)[number])
    ) {
      throw new AppError(401, "Invalid access token");
    }

    const user = await User.findById(payload.sub).select("_id email role status").lean();
    if (!user || user.status !== "active" || user.role !== payload.role) {
      throw new AppError(401, "Account unavailable");
    }

    req.user = { id: String(user._id), role: user.role, email: user.email };
    next();
  } catch (error) {
    next(error instanceof AppError ? error : new AppError(401, "Invalid or expired access token"));
  }
};

export function authorizeRoles(...allowedRoles: (typeof roles)[number][]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      next(new AppError(401, "Authentication required"));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new AppError(403, "You do not have permission to perform this action"));
      return;
    }
    next();
  };
}

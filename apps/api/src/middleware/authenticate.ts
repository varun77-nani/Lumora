import jwt, { type JwtPayload } from "jsonwebtoken";
import type { RequestHandler } from "express";
import { roles } from "@lumora/shared-types";
import { approvedRolesFor, isRole, resolveActiveRole } from "../modules/users/roles.js";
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
      !isRole(payload.role)
    ) {
      throw new AppError(401, "Invalid access token");
    }

    const user = await User.findById(payload.sub)
<<<<<<< HEAD
      .select("_id email role roles status")
      .lean();
    const activeRole = user && resolveActiveRole(user, payload.role);
    if (!user || user.status !== "active" || !activeRole) {
=======
      .select("_id email role roles status twoFactorEnabled +credentialVersion")
      .lean();
    const activeRole = user && resolveActiveRole(user, payload.role);
    if (!user || user.status !== "active" || !user.twoFactorEnabled || !activeRole ||
      (payload.cv ?? 0) !== (user.credentialVersion ?? 0)) {
>>>>>>> 590ae779eead837968710645bb0bed0125d89a90
      throw new AppError(401, "Account unavailable");
    }

    req.user = {
      id: String(user._id),
      role: activeRole,
      roles: approvedRolesFor(user),
      email: user.email,
    };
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

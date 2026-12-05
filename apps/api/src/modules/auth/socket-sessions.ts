import jwt from "jsonwebtoken";
import { roles } from "@lumora/shared-types";
import { config } from "../../config/env.js";
import { getIO } from "../../sockets/index.js";
import { User } from "../users/model.js";

export function protectSocketSessions(): void {
  const io = getIO();
  if (!io) return;
  for (const role of roles) {
    io.of(`/lumora/${role}`).use(async (socket, next) => {
      try {
        const token = socket.handshake.auth?.token;
        if (typeof token !== "string") throw new Error("Missing token");
        const payload = jwt.verify(token, config.LUMORA_JWT_ACCESS_SECRET);
        if (typeof payload === "string" || typeof payload.sub !== "string") throw new Error("Invalid token");
        const user = await User.findById(payload.sub).select("+credentialVersion twoFactorEnabled status").lean();
        if (!user || user.status !== "active" || !user.twoFactorEnabled ||
          (payload.cv ?? 0) !== (user.credentialVersion ?? 0)) throw new Error("Revoked token");
        next();
      } catch {
        next(new Error("Invalid or expired access token"));
      }
    });
  }
}

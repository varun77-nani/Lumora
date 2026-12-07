import { Server, type Namespace } from "socket.io";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { z } from "zod";
import { roles } from "@lumora/shared-types";
import { config } from "../config/env.js";
import { User } from "../modules/users/model.js";
import { approvedRolesFor, resolveActiveRole } from "../modules/users/roles.js";
import { Conversation } from "../modules/chat/model.js";
import { appendMessage, listMessages } from "../modules/chat/service.js";

let io: Server | undefined;
const roleNamespaces: Record<string, Namespace> = {};

export function getIO(): Server | undefined {
  return io;
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  for (const namespace of Object.values(roleNamespaces)) {
    namespace.to(`user:${userId}`).emit(event, payload);
  }
}

export function emitChatMessage(conversationId: string, message: unknown): void {
  const event = { conversationId, message };
  for (const namespace of Object.values(roleNamespaces)) {
    namespace.to(`conversation:${conversationId}`).emit("message:new", event);
  }
}

export function announceConversation(conversationId: string, participantIds: string[]): void {
  for (const namespace of Object.values(roleNamespaces)) {
    for (const participantId of participantIds) {
      const users = namespace.in(`user:${participantId}`);
      users.socketsJoin(`conversation:${conversationId}`);
      users.emit("conversation:new", { conversationId });
    }
  }
}

export function initSocket(server: import("node:http").Server): void {
  io = new Server(server, {
    cors: { origin: config.LUMORA_CORS_ORIGINS.split(",").map((origin) => origin.trim()), credentials: true },
  });

  for (const role of roles) {
    const namespace = io.of(`/lumora/${role}`);
    roleNamespaces[role] = namespace;
    namespace.use(async (socket, next) => {
      const token = socket.handshake.auth?.token;
      if (typeof token !== "string") {
        next(new Error("Authentication required"));
        return;
      }

      try {
        const verified = jwt.verify(token, config.LUMORA_JWT_ACCESS_SECRET);
        if (typeof verified === "string") throw new Error("Invalid access token");
        const payload = verified as JwtPayload;
        if (typeof payload.sub !== "string" || payload.role !== role) {
          throw new Error("Invalid access token");
        }
        const user = await User.findById(payload.sub)
          .select("_id role roles status name")
          .lean();
        const activeRole = user && resolveActiveRole(user, role);
        if (!user || user.status !== "active" || !activeRole) {
          throw new Error("Account unavailable");
        }
        socket.data.user = { id: String(user._id), role: activeRole, name: user.name };
        next();
      } catch {
        next(new Error("Invalid or expired access token"));
      }
    });

    namespace.on("connection", (socket) => {
      const user = socket.data.user as { id: string; role: string; name: string };
      socket.join(`user:${user.id}`);
      void Conversation.find({ participants: user.id }).select("_id").lean().then((conversations) => {
        for (const conversation of conversations) {
          const room = `conversation:${conversation._id}`;
          socket.join(room);
          namespace.to(room).emit("chat:presence", {
            conversationId: String(conversation._id),
            userId: user.id,
            name: user.name,
            status: "online",
          });
        }
      }).catch((error: unknown) => {
        console.error("Could not join conversation rooms", error);
        socket.disconnect(true);
      });

      socket.on("disconnect", () => {
        for (const room of [...socket.rooms].filter((item) => item.startsWith("conversation:"))) {
          namespace.to(room).emit("chat:presence", {
            conversationId: room.slice("conversation:".length),
            userId: user.id,
            name: user.name,
            status: "offline",
          });
        }
      });

      socket.on("chat:join", async (payload: unknown) => {
        const parsed = z.object({ conversationId: z.string().length(24) }).safeParse(payload);
        if (!parsed.success) {
          socket.emit("chat:error", { message: "Invalid conversation" });
          return;
        }
        try {
          await listMessages(parsed.data.conversationId, user.id);
          socket.join(`conversation:${parsed.data.conversationId}`);
        } catch (error) {
          console.error("Could not join chat conversation", error);
          socket.emit("chat:error", { message: "You cannot join this conversation" });
        }
      });

      socket.on("chat:send", async (payload: unknown) => {
        const parsed = z.object({
          conversationId: z.string().length(24),
          content: z.string().trim().min(1).max(5000),
        }).safeParse(payload);
        if (!parsed.success) {
          socket.emit("chat:error", { message: "Invalid chat message" });
          return;
        }

        try {
          const message = await appendMessage(
            parsed.data.conversationId,
            user.id,
            parsed.data.content,
          );
          emitChatMessage(parsed.data.conversationId, message);
        } catch (error) {
          console.error("Could not send chat message", error);
          socket.emit("chat:error", { message: "Message could not be sent" });
        }
      });

      socket.on("chat:typing", async (payload: unknown) => {
        const parsed = z.object({
          conversationId: z.string().length(24),
          isTyping: z.boolean(),
        }).safeParse(payload);
        if (!parsed.success) return;
        try {
          await listMessages(parsed.data.conversationId, user.id);
          socket.to(`conversation:${parsed.data.conversationId}`).emit("chat:typing", {
            conversationId: parsed.data.conversationId,
            userId: user.id,
            name: user.name,
            isTyping: parsed.data.isTyping,
          });
        } catch {
          socket.emit("chat:error", { message: "You cannot access this conversation" });
        }
      });
    });
  }
}

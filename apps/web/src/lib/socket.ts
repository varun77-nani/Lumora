import { io, type Socket } from "socket.io-client";
import type { Role } from "@lumora/shared-types";

let socket: Socket | null = null;
let socketRole: Role | null = null;

export function connectSocket(role: Role, token: string): Socket {
  if (socket && socketRole === role) {
    socket.auth = { token };
    if (!socket.connected) socket.connect();
    return socket;
  }
  socket?.disconnect();
  socketRole = role;
  socket = io(`${window.location.origin}/lumora/${role}`, {
    path: "/socket.io",
    auth: { token },
    transports: ["websocket", "polling"],
  });
  return socket;
}

export function getSocket(): Socket | null {
  return socket;
}

export function disconnectSocket(): void {
  socket?.disconnect();
  socket = null;
  socketRole = null;
}

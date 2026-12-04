import type { Role } from "@lumora/shared-types";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        role: Role;
        roles: Role[];
        email: string;
      };
    }
  }
}

export {};

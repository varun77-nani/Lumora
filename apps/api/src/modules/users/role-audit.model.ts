import { model, Schema, type Document, type Types } from "mongoose";
import { roles, type Role } from "@lumora/shared-types";

export interface RoleAssignmentAuditDocument extends Document {
  userId: Types.ObjectId;
  role: Role;
  action: "granted" | "revoked";
  actorId: Types.ObjectId;
  source: "registration" | "google-signin" | "role-request" | "admin-revocation";
  reason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const roleAssignmentAuditSchema = new Schema<RoleAssignmentAuditDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    role: { type: String, enum: roles, required: true },
    action: { type: String, enum: ["granted", "revoked"], required: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    source: {
      type: String,
      enum: ["registration", "google-signin", "role-request", "admin-revocation"],
      required: true,
    },
    reason: { type: String, trim: true, maxlength: 1000 },
  },
  { timestamps: true },
);

roleAssignmentAuditSchema.index({ userId: 1, createdAt: -1 });

export const RoleAssignmentAudit = model<RoleAssignmentAuditDocument>(
  "RoleAssignmentAudit",
  roleAssignmentAuditSchema,
);


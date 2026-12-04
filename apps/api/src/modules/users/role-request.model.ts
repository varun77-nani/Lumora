import { model, Schema, type Document, type Types } from "mongoose";
import {
  publicRoles,
  roleRequestStatuses,
  type PublicRole,
  type RoleRequestStatus,
} from "@lumora/shared-types";

export interface RoleRequestDocument extends Document {
  userId: Types.ObjectId;
  role: PublicRole;
  status: RoleRequestStatus;
  reason?: string;
  reviewNote?: string;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const roleRequestSchema = new Schema<RoleRequestDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: publicRoles, required: true },
    status: { type: String, enum: roleRequestStatuses, default: "pending", required: true },
    reason: { type: String, trim: true, maxlength: 1000 },
    reviewNote: { type: String, trim: true, maxlength: 1000 },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reviewedAt: Date,
  },
  { timestamps: true },
);

roleRequestSchema.index(
  { userId: 1, role: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } },
);

export const RoleRequest = model<RoleRequestDocument>("RoleRequest", roleRequestSchema);


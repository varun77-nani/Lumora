
import { model, Schema, type Document } from "mongoose";
import { roles, type Role } from "@lumora/shared-types";

export interface UserDocument extends Document {
  name: string;
  email: string;
  passwordHash?: string;
  role: Role;
  roles: Role[];
  isVerified: boolean;
  status: "active" | "suspended";
  termsAcceptance?: { version: string; acceptedAt: Date };
  refreshTokenVersion: number;
  credentialVersion: number;
  passwordResetHash?: string;
  passwordResetExpiresAt?: Date;
  twoFactorEnabled: boolean;
  twoFactorSecret?: string;
  twoFactorPendingSecret?: string;
  twoFactorPendingExpiresAt?: Date;
  twoFactorLastUsedCounter: number;
}

const userSchema = new Schema<UserDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: false, select: false },
    role: { type: String, enum: roles, required: true, index: true },
    roles: {
      type: [{ type: String, enum: roles }],
      default: function (this: UserDocument) {
        return this.role ? [this.role] : [];
      },
    },
    isVerified: { type: Boolean, default: false },
    status: { type: String, enum: ["active", "suspended"], default: "active" },
    termsAcceptance: {
      type: new Schema({ version: { type: String, required: true }, acceptedAt: { type: Date, required: true } }, { _id: false }),
      required: false,
      select: false,
    },
    refreshTokenVersion: { type: Number, default: 0, select: false },
    credentialVersion: { type: Number, default: 0, select: false },
    passwordResetHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date, select: false },
    twoFactorEnabled: { type: Boolean, default: false },
    twoFactorSecret: { type: String, select: false },
    twoFactorPendingSecret: { type: String, select: false },
    twoFactorPendingExpiresAt: { type: Date, select: false },
    twoFactorLastUsedCounter: { type: Number, default: -1, select: false },
  },
  { timestamps: true },
);

userSchema.index({ role: 1, status: 1 });
userSchema.index({ roles: 1, status: 1 });

userSchema.set("toJSON", {
  transform: (_doc, ret) => {
    const {
      passwordHash: _passwordHash,
      termsAcceptance: _termsAcceptance,
      refreshTokenVersion: _refreshTokenVersion,
      credentialVersion: _credentialVersion,
      passwordResetHash: _passwordResetHash,
      passwordResetExpiresAt: _passwordResetExpiresAt,
      twoFactorSecret: _twoFactorSecret,
      twoFactorPendingSecret: _twoFactorPendingSecret,
      twoFactorPendingExpiresAt: _twoFactorPendingExpiresAt,
      twoFactorLastUsedCounter: _twoFactorLastUsedCounter,
      __v: _version,
      ...safeUser
    } = ret;
    return safeUser;
  },
});

export const User = model<UserDocument>("User", userSchema);

export const roles = ["student", "company", "mentor", "admin"] as const;
export const CURRENT_TERMS_VERSION = "2026-12-14";
export type Role = (typeof roles)[number];
export const publicRoles = ["student", "company", "mentor"] as const;
export type PublicRole = (typeof publicRoles)[number];
export const roleRequestStatuses = ["pending", "approved", "rejected"] as const;
export type RoleRequestStatus = (typeof roleRequestStatuses)[number];

export const applicationStatuses = [
  "Applied",
  "UnderReview",
  "Shortlisted",
  "Selected",
  "Rejected",
] as const;
export type ApplicationStatus = (typeof applicationStatuses)[number];

export const internshipStatuses = ["draft", "published", "closed"] as const;
export type InternshipStatus = (typeof internshipStatuses)[number];

export const documentTypes = ["resume", "offerLetter", "report", "certificate"] as const;
export type DocumentType = (typeof documentTypes)[number];

export const allocationStatuses = ["active", "completed", "terminated"] as const;
export type AllocationStatus = (typeof allocationStatuses)[number];

export const notificationTypes = [
  "application",
  "task",
  "deadline",
  "feedback",
  "attendance",
  "certificate",
  "system",
] as const;
export type NotificationType = (typeof notificationTypes)[number];

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  roles: Role[];
  isVerified: boolean;
}

export interface RoleRequestInfo {
  id: string;
  role: PublicRole;
  status: RoleRequestStatus;
  reason?: string;
  reviewNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface AdminRoleRequest extends RoleRequestInfo {
  user: { id: string; name: string; email: string };
}

export interface RoleAuditInfo {
  id: string;
  userId: string;
  role: Role;
  action: "granted" | "revoked";
  actorId: string;
  source: "registration" | "google-signin" | "role-request" | "admin-revocation";
  reason?: string;
  createdAt: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: Record<string, unknown>;
}

export interface Skill {
  name: string;
  level: "beginner" | "intermediate" | "advanced" | "expert";
  verified?: boolean;
}

export interface ResumeAnalysis {
  skills: string[];
  education: { institution?: string; degree?: string; year?: number }[];
  experience: { company?: string; role?: string; from?: string; to?: string; summary?: string }[];
  keywords: string[];
  confidence?: number;
  analysisVersion: string;
  parsedAt: string;
}

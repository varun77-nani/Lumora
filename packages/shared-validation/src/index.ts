import { z } from "zod";
import { CURRENT_TERMS_VERSION, documentTypes, publicRoles, roles } from "@lumora/shared-types";

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  password: z.string().min(6, "Password must be at least six characters").max(128),
  role: z.enum(publicRoles).default("student"),
  termsVersion: z.literal(CURRENT_TERMS_VERSION, { errorMap: () => ({ message: "Accept the current Terms and Conditions to create an account" }) }),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(254),
});

export const resetPasswordSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  password: registerSchema.shape.password,
});

export const twoFactorLoginSchema = z.object({
  challengeToken: z.string().min(1).max(2048),
  code: z.string().regex(/^\d{6}$/),
});

export const twoFactorChallengeSchema = twoFactorLoginSchema.pick({ challengeToken: true });

export const twoFactorCodeSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
});

const twoFactorIdentityFields = {
  password: z.string().min(1).max(128).optional(),
  idToken: z.string().min(1).max(8192).optional(),
};

function hasOneIdentityMethod(input: { password?: string; idToken?: string }): boolean {
  return Boolean(input.password) !== Boolean(input.idToken);
}

export const twoFactorEnrollmentSchema = z.object(twoFactorIdentityFields)
  .strict()
  .refine(hasOneIdentityMethod, "Provide either a password or a Google identity token");

export const twoFactorDisableSchema = z.object({
  ...twoFactorIdentityFields,
  code: z.string().regex(/^\d{6}$/),
})
  .strict()
  .refine(hasOneIdentityMethod, "Provide either a password or a Google identity token");

export const roleRequestSchema = z.object({
  role: z.enum(publicRoles),
  reason: z.string().trim().max(1000).optional(),
});

export const switchRoleSchema = z.object({
  role: z.enum(roles),
});

export const reviewRoleRequestSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  reviewNote: z.string().trim().max(1000).optional(),
});

export const revokeRoleSchema = z.object({
  reason: z.string().trim().min(8).max(1000),
});

export const studentProfileSchema = z.object({
  college: z.string().trim().max(160).optional(),
  degree: z.string().trim().max(120).optional(),
  branch: z.string().trim().max(120).optional(),
  graduationYear: z.number().int().min(2000).max(2100).optional(),
  cgpa: z.number().min(0).max(10).optional(),
  skills: z.array(z.string().trim().min(1).max(80)).max(100).optional(),
  interests: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
});

export const companyProfileSchema = z.object({
  companyName: z.string().trim().min(2).max(160).optional(),
  website: z.string().url().max(500).optional(),
  industry: z.string().trim().max(120).optional(),
  location: z.string().trim().max(160).optional(),
  description: z.string().trim().max(5000).optional(),
});

export const createInternshipSchema = z.object({
  title: z.string().trim().min(3).max(200),
  domain: z.string().trim().min(2).max(120),
  description: z.string().trim().min(20).max(10000),
  location: z.string().trim().max(160).optional(),
  mode: z.enum(["remote", "onsite", "hybrid"]).default("onsite"),
  durationMonths: z.number().int().positive().max(36).optional(),
  stipendAmount: z.number().nonnegative().optional(),
  requiredSkills: z.array(z.string().trim().min(1).max(80)).max(100).default([]),
  preferredSkills: z.array(z.string().trim().min(1).max(80)).max(100).default([]),
  eligibility: z.object({
    degrees: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
    branches: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
    minCGPA: z.number().min(0).max(10).optional(),
    graduationYears: z.array(z.number().int().min(2000).max(2100)).max(50).optional(),
  }).optional(),
  openings: z.number().int().positive().max(1000).default(1),
  deadline: z.coerce.date(),
  startDate: z.coerce.date().optional(),
});

export const updateInternshipSchema = createInternshipSchema.partial();

export const applicationStatusSchema = z.enum([
  "Applied",
  "UnderReview",
  "Shortlisted",
  "Selected",
  "Rejected",
]);

export const allocationSchema = z.object({
  applicationId: z.string().length(24),
  mentorId: z.string().length(24).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
});

export const createTaskSchema = z.object({
  allocationId: z.string().length(24),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(10).max(5000),
  priority: z.enum(["low", "medium", "high", "critical"]).default("medium"),
  deadline: z.coerce.date(),
});

export const updateTaskSchema = createTaskSchema.omit({ allocationId: true }).partial();

export const submissionSchema = z.object({
  repoUrl: z.string().url().max(1000).optional(),
  liveUrl: z.string().url().max(1000).optional(),
  notes: z.string().trim().max(3000).optional(),
});

export const feedbackSchema = z.object({
  rating: z.number().min(0).max(10),
});

export const evaluationSchema = z.object({
  allocationId: z.string().length(24),
  scores: z.object({
    taskCompletion: z.number().min(0).max(10),
    attendance: z.number().min(0).max(10),
    technicalSkill: z.number().min(0).max(10),
    communication: z.number().min(0).max(10),
    feedback: z.number().min(0).max(10),
  }),
  period: z.enum(["monthly", "midterm", "final"]).default("final"),
});

export const documentUploadSchema = z.object({
  type: z.enum(documentTypes),
  relatedEntity: z.object({
    internshipId: z.string().length(24).optional(),
    allocationId: z.string().length(24).optional(),
  }).optional().refine(
    (entity) => !entity?.internshipId || !entity.allocationId,
    "Choose one related resource",
  ),
});

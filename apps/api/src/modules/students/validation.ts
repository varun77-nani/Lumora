import { z } from "zod";
import { studentProfileSchema } from "@lumora/shared-validation";

const month = z.string().regex(/^(?:|[0-9]{4}-(?:0[1-9]|1[0-2]))$/, "Use a valid month");
const optionalText = (max: number) => z.string().trim().max(max).optional();

export const studentProfileUpdateSchema = studentProfileSchema.extend({
  graduationYear: z.number().int().min(2000).max(2100).nullable().optional(),
  cgpa: z.number().min(0).max(10).nullable().optional(),
  phone: optionalText(40),
  location: optionalText(160),
  preferredModes: z.array(z.enum(["remote", "onsite", "hybrid"])).max(3).optional(),
  preferredLocations: z.array(z.string().trim().min(1).max(160)).max(20).optional(),
  ignoredResumeSkills: z.array(z.string().trim().min(1).max(100)).max(200).optional(),
  bio: optionalText(2000),
  skills: z.array(z.union([
    z.string().trim().min(1).max(80),
    z.object({
      name: z.string().trim().min(1).max(80),
      level: z.string().trim().min(1).max(40),
    }),
  ])).max(100).optional(),
  experience: z.array(z.object({
    company: z.string().trim().min(1).max(160),
    role: z.string().trim().min(1).max(160),
    startMonth: month.optional(),
    endMonth: month.optional(),
    summary: optionalText(2000),
  }).refine((item) => !item.startMonth || !item.endMonth || item.startMonth <= item.endMonth, {
    message: "End month must not precede start month",
    path: ["endMonth"],
  })).max(50).optional(),
  certifications: z.array(z.object({
    name: z.string().trim().min(1).max(160),
    issuer: optionalText(160),
    issueMonth: month.optional(),
    credentialUrl: z.string().trim().max(1000).refine(
      (value) => !value || /^https?:\/\//i.test(value) && z.string().url().safeParse(value).success,
      "Use an HTTP or HTTPS URL",
    ).optional(),
  })).max(50).optional(),
});

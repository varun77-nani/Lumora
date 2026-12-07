import { config } from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import { z } from "zod";

async function post<T>(path: string, payload: unknown, schema: z.ZodType<T>): Promise<T> {
  const apiKey = config.LUMORA_AI_INTERNAL_API_KEY;
  if (!apiKey) throw new AppError(503, "AI integration is not configured");

  let response: Response;
  try {
    response = await fetch(`${config.LUMORA_AI_BASE_URL}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-api-key": apiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    throw new AppError(502, "AI service is unavailable");
  }

  if (!response.ok) {
    const detail = response.status === 401 ? "AI service rejected the API credentials" : "AI service request failed";
    throw new AppError(502, detail);
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) throw new AppError(502, "AI service returned invalid JSON");
    throw error;
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new AppError(502, "AI service returned an invalid response");
  return parsed.data;
}

const optionalText = z.string().max(4000).nullable().optional();
const parsedResumeSchema = z.object({
  full_name: optionalText, email: optionalText, phone: optionalText, professional_summary: optionalText,
  skills: z.array(z.string().max(100)).max(200),
  education: z.array(z.object({
    institution: optionalText, degree: optionalText, branch: optionalText,
    year: z.number().int().nullable().optional(), grade: optionalText, description: optionalText,
  })).max(30),
  experience: z.array(z.object({ company: optionalText, role: optionalText, duration: optionalText, summary: optionalText })).max(30),
  projects: z.array(z.object({ name: optionalText, description: optionalText, technologies: z.array(z.string().max(100)).max(200) })).max(30).default([]),
  certifications: z.array(z.object({ name: z.string().max(1000), issuer: optionalText, date: optionalText })).max(30).default([]),
  keywords: z.array(z.string().max(100)).max(100),
  confidence: z.number().min(0).max(1),
  analysis_version: z.string().max(40),
  analysis_method: z.enum(["rules", "spacy"]).default("rules"),
  analysis_warnings: z.array(z.string().max(500)).max(10).default([]),
});

const matchSchema = z.object({
  internship_id: z.string(), score: z.number().min(0).max(100),
  matched_skills: z.array(z.string()), missing_skills: z.array(z.string()), rationale: z.string(),
});
const skillGapSchema = z.object({
  gaps: z.array(z.object({ name: z.string(), severity: z.string() })),
  coverage_pct: z.number().min(0).max(100),
});
export type ParsedResume = z.infer<typeof parsedResumeSchema>;
export type AiMatch = z.infer<typeof matchSchema>;

export const aiClient = {
  parseResume: (resumeUrl: string, studentId: string) =>
    post("/ai/parse-resume", { resume_url: resumeUrl, student_id: studentId }, parsedResumeSchema),
  match: (student: object, internships: object[]) =>
    post("/ai/match", { student, internships }, z.array(matchSchema)),
  skillGap: (studentSkills: string[], requiredSkills: string[]) =>
    post(
      "/ai/skill-gap",
      { student_skills: studentSkills, required_skills: requiredSkills },
      skillGapSchema,
    ),
};

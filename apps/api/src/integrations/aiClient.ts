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
    let detail = response.status === 401 ? "AI service rejected the API credentials" : "AI service request failed";
    if (path === "/ai/parse-resume" && (response.status === 422 || response.status === 413 || response.status === 503)) {
      const body: unknown = await response.json().catch(() => null);
      const knownErrors = [
        "Could not retrieve resume", "Resume URL host is not allowed",
        "Private resume access was rejected by storage", "Private resume was not found in storage",
        "Private resume retrieval timed out", "Invalid NLP provider configuration",
        "Password-protected resumes cannot be analyzed", "Resume exceeds the 20 page limit",
        "Scanned resume page is too large to analyze", "Scanned resume could not be read; OCR is unavailable or failed",
        "Resume PDF is malformed or unreadable", "No readable text was found in the resume",
        "Resume must be a PDF file", "Resume exceeds the 10 MB limit",
      ];
      const parsed = z.object({ detail: z.string() }).safeParse(body);
      if (parsed.success && knownErrors.includes(parsed.data.detail)) detail = parsed.data.detail;
    }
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
  interests: z.array(z.string().max(100)).max(50).default([]),
  achievements: z.array(z.string().max(1000)).max(30).default([]),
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

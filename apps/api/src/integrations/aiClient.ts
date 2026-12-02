import { config } from "../config/env.js";
import { AppError } from "../utils/AppError.js";

async function post<T>(path: string, payload: unknown): Promise<T> {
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
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new AppError(502, "AI service is unavailable");
  }

  if (!response.ok) {
    const detail = response.status === 401 ? "AI service rejected the API credentials" : "AI service request failed";
    throw new AppError(502, detail);
  }
  return response.json() as Promise<T>;
}

export interface ParsedResume {
  skills: string[];
  education: { institution?: string; degree?: string; year?: number }[];
  experience: { company?: string; role?: string; summary?: string }[];
  keywords: string[];
  confidence: number;
  analysis_version: string;
}

export interface AiMatch {
  internship_id: string;
  score: number;
  matched_skills: string[];
  missing_skills: string[];
  rationale: string;
}

export const aiClient = {
  parseResume: (resumeUrl: string, studentId: string) =>
    post<ParsedResume>("/ai/parse-resume", { resume_url: resumeUrl, student_id: studentId }),
  match: (student: object, internships: object[]) =>
    post<AiMatch[]>("/ai/match", { student, internships }),
  skillGap: (studentSkills: string[], requiredSkills: string[]) =>
    post<{ gaps: { name: string; severity: string }[]; coverage_pct: number }>(
      "/ai/skill-gap",
      { student_skills: studentSkills, required_skills: requiredSkills },
    ),
};

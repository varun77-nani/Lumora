import { Queue, Worker, type Job } from "bullmq";
import { redis } from "../config/redis.js";
import { privateDownloadUrl } from "../integrations/storage.js";
import { aiClient } from "../integrations/aiClient.js";
import { Document } from "../modules/documents/model.js";
import { StudentProfile } from "../modules/students/model.js";
import { randomUUID } from "node:crypto";

interface ResumeAnalysisJob {
  documentId: string;
  studentId: string;
}

let queue: Queue<ResumeAnalysisJob> | undefined;

export async function enqueueResumeAnalysis(data: ResumeAnalysisJob, retry = false): Promise<void> {
  queue ??= new Queue<ResumeAnalysisJob>("lumora-ai-reindex", { connection: redis });
  await queue.add("parse-resume", data, {
    jobId: `resume-${data.documentId}${retry ? `-${randomUUID()}` : ""}`,
    attempts: 3,
    backoff: { type: "exponential", delay: 2_000 },
    removeOnComplete: true,
    removeOnFail: true,
  });
}

export async function processResume(job: Pick<Job<ResumeAnalysisJob>, "data" | "opts" | "attemptsMade">): Promise<void> {
  try {
    const profile = await StudentProfile.findOneAndUpdate(
      { userId: job.data.studentId, resumeDocumentId: job.data.documentId, resumeAnalysisStatus: { $in: ["pending", "processing"] } },
      { $set: { resumeAnalysisStatus: "processing" } },
    ).select("_id");
    if (!profile) return;
    const document = await Document.findOne({
      _id: job.data.documentId,
      ownerId: job.data.studentId,
      type: "resume",
    }).select("publicId originalName");
    if (!document) throw new Error("Resume document no longer exists");
    const parsed = await aiClient.parseResume(
      privateDownloadUrl(document.publicId, document.originalName),
      job.data.studentId,
    );
    await StudentProfile.updateOne(
      { userId: job.data.studentId, resumeDocumentId: document._id },
      {
        $set: {
          resumeParsed: {
            fullName: parsed.full_name,
            email: parsed.email,
            phone: parsed.phone,
            professionalSummary: parsed.professional_summary,
            skills: parsed.skills,
            education: parsed.education,
            experience: parsed.experience,
            projects: parsed.projects,
            certifications: parsed.certifications,
            keywords: parsed.keywords,
            confidence: parsed.confidence,
            analysisVersion: parsed.analysis_version,
            analysisMethod: parsed.analysis_method,
            analysisWarnings: parsed.analysis_warnings,
            parsedAt: new Date(),
          },
          resumeAnalysisStatus: "completed",
        },
      },
    );
  } catch (error) {
    const maxAttempts = job.opts.attempts ?? 1;
    if (job.attemptsMade + 1 >= maxAttempts) {
      await StudentProfile.updateOne(
        { userId: job.data.studentId, resumeDocumentId: job.data.documentId },
        { $set: { resumeAnalysisStatus: "failed" } },
      );
    }
    throw error;
  }
}

export function startResumeAnalysisWorker(): Worker<ResumeAnalysisJob> {
  const worker = new Worker<ResumeAnalysisJob>(
    "lumora-ai-reindex",
    processResume,
    { connection: redis.duplicate() },
  );
  worker.on("failed", (job) => {
    console.error(`Resume analysis job ${job?.id ?? "unknown"} failed`);
  });
  return worker;
}

export async function closeResumeAnalysisQueue(): Promise<void> {
  if (queue) {
    await queue.close();
    queue = undefined;
  }
}

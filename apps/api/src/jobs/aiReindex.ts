import { Queue, Worker, type Job } from "bullmq";
import { redis } from "../config/redis.js";
import { privateDownloadUrl } from "../integrations/storage.js";
import { aiClient } from "../integrations/aiClient.js";
import { Document } from "../modules/documents/model.js";
import { StudentProfile } from "../modules/students/model.js";

interface ResumeAnalysisJob {
  documentId: string;
  studentId: string;
}

const queue = new Queue<ResumeAnalysisJob>("lumora-ai-reindex", { connection: redis });

export async function enqueueResumeAnalysis(data: ResumeAnalysisJob): Promise<void> {
  await queue.add("parse-resume", data, {
    attempts: 3,
    backoff: { type: "exponential", delay: 2_000 },
    removeOnComplete: 1000,
    removeOnFail: 5000,
  });
}

async function processResume(job: Job<ResumeAnalysisJob>): Promise<void> {
  const document = await Document.findOne({
    _id: job.data.documentId,
    ownerId: job.data.studentId,
    type: "resume",
  }).select("publicId originalName");
  if (!document) throw new Error("Resume document no longer exists");

  try {
    const parsed = await aiClient.parseResume(
      privateDownloadUrl(document.publicId, document.originalName),
      job.data.studentId,
    );
    await StudentProfile.updateOne(
      { userId: job.data.studentId, resumeDocumentId: document._id },
      {
        $set: {
          resumeParsed: {
            skills: parsed.skills,
            education: parsed.education,
            experience: parsed.experience,
            keywords: parsed.keywords,
            confidence: parsed.confidence,
            analysisVersion: parsed.analysis_version,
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
        { userId: job.data.studentId, resumeDocumentId: document._id },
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
  worker.on("failed", (job, error) => {
    console.error(`Resume analysis job ${job?.id ?? "unknown"} failed`, error);
  });
  return worker;
}

export async function closeResumeAnalysisQueue(): Promise<void> {
  await queue.close();
}

import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import http from "node:http";
import mongoose from "mongoose";
import { connectRedis, redis } from "./config/redis.js";
import {
  closeNotificationQueue,
  startNotificationWorker,
} from "./jobs/notifications.js";
import { closeResumeAnalysisQueue, startResumeAnalysisWorker } from "./jobs/aiReindex.js";
import { closeCertificateQueue, startCertificateWorker } from "./jobs/certificates.js";
import { startReminderWorker } from "./jobs/reminders.js";
import { authRouter } from "./modules/auth/routes.js";
import { protectSocketSessions } from "./modules/auth/socket-sessions.js";
import { studentRouter } from "./modules/students/routes.js";
import { companyRouter } from "./modules/companies/routes.js";
import { mentorRouter } from "./modules/mentors/routes.js";
import { internshipRouter } from "./modules/internships/routes.js";
import { applicationRouter } from "./modules/applications/routes.js";
import { allocationRouter } from "./modules/allocations/routes.js";
import { taskRouter } from "./modules/tasks/routes.js";
import { submissionRouter } from "./modules/submissions/routes.js";
import { attendanceRouter } from "./modules/attendance/routes.js";
import { evaluationRouter } from "./modules/evaluations/routes.js";
import { notificationRouter } from "./modules/notifications/routes.js";
import { analyticsRouter } from "./modules/reports/analytics.routes.js";
import { reportRouter } from "./modules/reports/report.routes.js";
import { initSocket } from "./sockets/index.js";
import { chatRouter } from "./modules/chat/routes.js";
import { adminRouter } from "./modules/admin/routes.js";
import { documentRouter } from "./modules/documents/routes.js";
import { certificateRouter } from "./modules/certificates/routes.js";
import { connectDB } from "./config/db.js";
import { config, corsOrigins } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/error.js";
const app = express();
const server = http.createServer(app);
let stopWorker: (() => Promise<void>) | undefined;

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({
  origin: corsOrigins,
  credentials: true,
}));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use("/api/v1", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
}));

app.get("/health", (_req, res) => {
  res.json({
    success: true,
    data: {
      status: mongoose.connection.readyState === 1 ? "ok" : "degraded",
      service: "lumora-api",
    },
  });
});

app.use("/api/v1/auth", authRouter);
app.use("/api/v1/students", studentRouter);
app.use("/api/v1/companies", companyRouter);
app.use("/api/v1/mentors", mentorRouter);
app.use("/api/v1/internships", internshipRouter);
app.use("/api/v1/applications", applicationRouter);
app.use("/api/v1/allocations", allocationRouter);
app.use("/api/v1/tasks", taskRouter);
app.use("/api/v1/submissions", submissionRouter);
app.use("/api/v1/attendance", attendanceRouter);
app.use("/api/v1/evaluations", evaluationRouter);
app.use("/api/v1/notifications", notificationRouter);
app.use("/api/v1/documents", documentRouter);
app.use("/api/v1/certificates", certificateRouter);
app.use("/api/v1/analytics", analyticsRouter);
app.use("/api/v1/reports", reportRouter);
app.use("/api/v1/conversations", chatRouter);
app.use("/api/v1/admin", adminRouter);

app.use(notFound);
app.use(errorHandler);

async function start(): Promise<void> {
  await connectDB();
  await connectRedis();
  initSocket(server);
  const stopReminderWorker = await startReminderWorker();
  const worker = startNotificationWorker();
  const resumeWorker = startResumeAnalysisWorker();
  const certificateWorker = startCertificateWorker();
  stopWorker = async () => {
    await Promise.all([worker.close(), resumeWorker.close(), certificateWorker.close(), stopReminderWorker()]);
  };
  protectSocketSessions();
  server.listen(config.PORT, () => {
    console.info(`Lumora API listening on port ${config.PORT}`);
  });
}

async function shutdown(signal: string): Promise<void> {
  console.info(`Received ${signal}; shutting down Lumora API`);
  server.close(async (error) => {
    if (error) {
      console.error("Failed to close HTTP server cleanly", error);
      process.exitCode = 1;
    }
    await stopWorker?.();
    await closeNotificationQueue();
    await closeResumeAnalysisQueue();
    await closeCertificateQueue();
    await redis.quit();
    await mongoose.disconnect();
  });
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
void start().catch(async (error: unknown) => {
  console.error("Failed to start Lumora API", error);
  process.exitCode = 1;
  await stopWorker?.();
  redis.disconnect();
  await mongoose.disconnect();
});

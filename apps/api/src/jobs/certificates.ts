import { Queue, Worker, type Job } from "bullmq";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { redis } from "../config/redis.js";
import { config } from "../config/env.js";
import { uploadPrivateAsset } from "../integrations/storage.js";
import { Allocation } from "../modules/allocations/model.js";
import { Certificate } from "../modules/certificates/model.js";
import { Internship } from "../modules/internships/model.js";
import { User } from "../modules/users/model.js";
import { enqueueNotification } from "./notifications.js";

interface CertificateJobData {
  certificateId: string;
}

let queue: Queue<CertificateJobData> | undefined;

function getCertificateQueue(): Queue<CertificateJobData> {
  queue ??= new Queue<CertificateJobData>("lumora-certificate-generation", {
    connection: redis,
  });
  return queue;
}

export async function enqueueCertificatePdf(certificateId: string): Promise<void> {
  await getCertificateQueue().add("generate-pdf", { certificateId }, {
    attempts: 3,
    backoff: { type: "exponential", delay: 2_000 },
    removeOnComplete: 1000,
    removeOnFail: 5000,
  });
}

async function createCertificatePdf(
  studentName: string,
  internshipTitle: string,
  certificateNumber: string,
  verificationHash: string,
  issuedAt: Date,
): Promise<Buffer> {
  const document = await PDFDocument.create();
  const page = document.addPage([842, 595]);
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const purple = rgb(0.38, 0.33, 0.93);

  page.drawRectangle({
    x: 24,
    y: 24,
    width: 794,
    height: 547,
    borderColor: purple,
    borderWidth: 3,
  });
  page.drawText("LUMORA", { x: 325, y: 505, size: 30, font: bold, color: purple });
  page.drawText("CERTIFICATE OF INTERNSHIP COMPLETION", {
    x: 185, y: 462, size: 16, font: bold, color: rgb(0.2, 0.2, 0.28),
  });
  page.drawText("This certifies that", {
    x: 355, y: 405, size: 13, font: regular, color: rgb(0.35, 0.35, 0.42),
  });
  page.drawText(studentName.slice(0, 100), {
    x: 421 - bold.widthOfTextAtSize(studentName.slice(0, 100), 27) / 2,
    y: 358,
    size: 27,
    font: bold,
    color: rgb(0.1, 0.1, 0.16),
  });
  page.drawText(`has successfully completed the internship program "${internshipTitle.slice(0, 140)}".`, {
    x: 90, y: 310, size: 13, font: regular, color: rgb(0.2, 0.2, 0.28),
  });
  page.drawText(`Certificate No. ${certificateNumber}`, {
    x: 62, y: 65, size: 10, font: bold, color: rgb(0.35, 0.35, 0.42),
  });
  page.drawText(`Issued ${issuedAt.toISOString().slice(0, 10)}`, {
    x: 62, y: 48, size: 9, font: regular, color: rgb(0.35, 0.35, 0.42),
  });

  const verificationUrl = `${config.LUMORA_FRONTEND_URL}/verify/${verificationHash}`;
  const qrData = await QRCode.toDataURL(verificationUrl, { width: 160, margin: 1 });
  const qrImage = await document.embedPng(Buffer.from(qrData.split(",")[1], "base64"));
  page.drawImage(qrImage, { x: 700, y: 42, width: 84, height: 84 });

  return Buffer.from(await document.save());
}

async function processCertificate(job: Job<CertificateJobData>): Promise<void> {
  const certificate = await Certificate.findById(job.data.certificateId)
    .select("+verificationHash +publicId +url");
  if (!certificate) throw new Error("Certificate no longer exists");
  const certificateDocument = certificate;

  async function notifyReady() {
    await enqueueNotification({
      userId: String(certificateDocument.studentId),
      type: "certificate",
      title: "Your certificate is ready",
      body: `Certificate ${certificateDocument.certificateNumber} is available to download.`,
      entityRef: { kind: "certificate", id: String(certificateDocument._id) },
      dedupeKey: `certificate-ready-${certificateDocument._id}`,
    });
  }

  if (certificate.status === "ready" && certificate.publicId) {
    await notifyReady();
    return;
  }

  try {
    const [student, internship, allocation] = await Promise.all([
      User.findById(certificate.studentId).select("name").lean(),
      Internship.findById(certificate.internshipId).select("title").lean(),
      Allocation.findById(certificate.allocationId).select("status").lean(),
    ]);
    if (!student || !internship || allocation?.status !== "completed") {
      throw new Error("Certificate source records are unavailable or incomplete");
    }

    const pdf = await createCertificatePdf(
      student.name,
      internship.title,
      certificate.certificateNumber,
      certificate.verificationHash,
      certificate.issuedAt,
    );
    const stored = await uploadPrivateAsset(
      pdf,
      certificate.certificateNumber,
      "lumora/certificates",
      true,
    );
    certificate.publicId = stored.publicId;
    certificate.url = stored.url;
    certificate.status = "ready";
    await certificate.save();
  } catch (error) {
    certificate.status = "failed";
    await certificate.save();
    throw error;
  }
  await notifyReady();
}

export function startCertificateWorker(): Worker<CertificateJobData> {
  const worker = new Worker<CertificateJobData>(
    "lumora-certificate-generation",
    processCertificate,
    { connection: redis.duplicate() },
  );
  worker.on("failed", (job, error) => {
    console.error(`Certificate job ${job?.id ?? "unknown"} failed`, error);
  });
  return worker;
}

export async function closeCertificateQueue(): Promise<void> {
  if (queue) await queue.close();
}

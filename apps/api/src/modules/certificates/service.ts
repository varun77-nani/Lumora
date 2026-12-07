import { randomBytes } from "node:crypto";
import type { Role } from "@lumora/shared-types";
import { Allocation, type AllocationDocument } from "../allocations/model.js";
import { CompanyProfile } from "../companies/model.js";
import { Evaluation } from "../evaluations/model.js";
import { Internship } from "../internships/model.js";
import { Certificate, CertificateSequence, type CertificateDocument } from "./model.js";
import { AppError } from "../../utils/AppError.js";
import { enqueueCertificatePdf } from "../../jobs/certificates.js";
import { privateDownloadUrl } from "../../integrations/storage.js";

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

async function nextCertificateSequence(year: number) {
  try {
    return await CertificateSequence.findOneAndUpdate(
      { year },
      { $inc: { sequence: 1 } },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    const sequence = await CertificateSequence.findOneAndUpdate(
      { year },
      { $inc: { sequence: 1 } },
      { new: true },
    );
    if (!sequence) throw error;
    return sequence;
  }
}

async function createForCompletedAllocation(allocation: AllocationDocument) {
  const allocationId = allocation._id;
  const existing = await Certificate.findOne({ allocationId }).select("+verificationHash +publicId +url");
  if (existing) {
    if (existing.status === "failed") {
      existing.status = "pending";
      await existing.save();
      try {
        await enqueueCertificatePdf(String(existing._id));
      } catch (error) {
        existing.status = "failed";
        await existing.save();
        throw error;
      }
    }
    return existing;
  }

  const year = new Date().getFullYear();
  const sequence = await nextCertificateSequence(year);
  const certificateNumber = `LMR-${year}-${String(sequence.sequence).padStart(6, "0")}`;
  let certificate: CertificateDocument;
  try {
    certificate = await Certificate.create({
      allocationId: allocation._id,
      studentId: allocation.studentId,
      internshipId: allocation.internshipId,
      certificateNumber,
      verificationHash: randomBytes(32).toString("hex"),
      status: "pending",
    });
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    const createdByConcurrentRequest = await Certificate.findOne({ allocationId });
    if (createdByConcurrentRequest) return createdByConcurrentRequest;
    throw error;
  }

  try {
    await enqueueCertificatePdf(String(certificate._id));
  } catch (error) {
    certificate.status = "failed";
    await certificate.save();
    throw error;
  }
  return certificate;
}

export async function generate(allocationId: string, requesterId: string, role: Role) {
  const allocation = await Allocation.findById(allocationId);
  if (!allocation) throw new AppError(404, "Allocation not found");
  if (role === "company") {
    const company = await CompanyProfile.findOne({ userId: requesterId }).select("_id");
    if (!company || String(company._id) !== String(allocation.companyId)) {
      throw new AppError(404, "Allocation not found");
    }
  }
  if (role !== "admin" && role !== "company") {
    throw new AppError(403, "You cannot issue certificates");
  }
  if (allocation.status !== "completed") {
    throw new AppError(409, "Complete the internship allocation before issuing a certificate");
  }
  if (!await Evaluation.exists({ allocationId: allocation._id, period: "final" })) {
    throw new AppError(409, "A final evaluation is required before issuing a certificate");
  }
  return createForCompletedAllocation(allocation);
}

export async function generateIfEligible(allocationId: string) {
  const allocation = await Allocation.findById(allocationId);
  if (!allocation || allocation.status !== "completed") return null;
  if (!await Evaluation.exists({ allocationId: allocation._id, period: "final" })) return null;
  return createForCompletedAllocation(allocation);
}

export async function listForStudent(studentId: string) {
  const certificates = await Certificate.find({ studentId })
    .select("-verificationHash -publicId -url")
    .populate("internshipId", "title")
    .sort({ issuedAt: -1 })
    .lean();
  return certificates.map((certificate) => ({
    ...certificate,
    downloadPath: certificate.status === "ready"
      ? `/certificates/${certificate._id}/download`
      : undefined,
  }));
}

export async function getDownloadUrl(certificateId: string, studentId: string) {
  const certificate = await Certificate.findOne({ _id: certificateId, studentId })
    .select("+publicId");
  if (!certificate) throw new AppError(404, "Certificate not found");
  if (certificate.status !== "ready" || !certificate.publicId) {
    throw new AppError(409, "Certificate PDF is not ready yet");
  }
  return {
    url: privateDownloadUrl(certificate.publicId, `${certificate.certificateNumber}.pdf`),
    expiresInSeconds: 600,
  };
}

export async function verify(hash: string) {
  const certificate = await Certificate.findOne({ verificationHash: hash })
    .select("+verificationHash")
    .populate("studentId", "name")
    .populate("internshipId", "title")
    .lean();
  if (!certificate) throw new AppError(404, "Certificate not found");
  if (certificate.status !== "ready") {
    throw new AppError(409, "Certificate is not ready for verification");
  }
  return {
    valid: true,
    certificateNumber: certificate.certificateNumber,
    issuedAt: certificate.issuedAt,
    student: certificate.studentId,
    internship: certificate.internshipId,
  };
}

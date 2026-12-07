import { Types } from "mongoose";
import type { DocumentType, Role } from "@lumora/shared-types";
import { Allocation } from "../allocations/model.js";
import { Application } from "../applications/model.js";
import { CompanyProfile } from "../companies/model.js";
import { Internship } from "../internships/model.js";
import { StudentProfile } from "../students/model.js";
import { privateDownloadUrl, uploadPrivateAsset, deletePrivateAsset } from "../../integrations/storage.js";
import { Document } from "./model.js";
import { AppError } from "../../utils/AppError.js";
import { assertPdf, assertPdfOrDocx, MAX_PRIVATE_FILE_BYTES, sanitizeFileName } from "../../utils/privateFileValidation.js";

async function assertRelatedEntityAccess(
  userId: string,
  role: Role,
  relatedEntity?: { internshipId?: string; allocationId?: string },
): Promise<void> {
  if (relatedEntity?.internshipId) {
    const internship = await Internship.findById(relatedEntity.internshipId).select("companyId");
    if (!internship) throw new AppError(404, "Related internship not found");
    if (role !== "admin") {
      const company = await CompanyProfile.findOne({ userId }).select("_id");
      if (!company || String(company._id) !== String(internship.companyId)) {
        throw new AppError(403, "You cannot attach a document to this internship");
      }
    }
  }

  if (relatedEntity?.allocationId) {
    const allocation = await Allocation.findById(relatedEntity.allocationId)
      .select("studentId mentorId companyId");
    if (!allocation) throw new AppError(404, "Related allocation not found");
    if (role === "admin") return;
    if (role === "student" && String(allocation.studentId) === userId) return;
    if (role === "mentor" && String(allocation.mentorId) === userId) return;
    if (role === "company") {
      const company = await CompanyProfile.findOne({ userId }).select("_id");
      if (company && String(company._id) === String(allocation.companyId)) return;
    }
    throw new AppError(403, "You cannot attach a document to this allocation");
  }
}

export async function upload(
  ownerId: string,
  ownerRole: Role,
  file: Express.Multer.File | undefined,
  type: DocumentType,
  relatedEntity?: { internshipId?: string; allocationId?: string },
) {
  if (!file) throw new AppError(422, "Choose a document to upload");
  if (file.size < 1 || file.size > MAX_PRIVATE_FILE_BYTES) {
    throw new AppError(413, "Document must be smaller than 10 MB");
  }
  if (type === "resume" && ownerRole !== "student") {
    throw new AppError(403, "Only students can upload resumes");
  }
  if (type === "certificate") {
    throw new AppError(422, "Certificates are issued by Lumora and cannot be uploaded");
  }
  if (type === "resume") assertPdf(file);
  else assertPdfOrDocx(file);
  await assertRelatedEntityAccess(ownerId, ownerRole, relatedEntity);
  const fileExtension = file.mimetype === "application/pdf" ? ".pdf" : ".docx";

  const documentId = new Types.ObjectId();
  const stored = await uploadPrivateAsset(
    file.buffer,
    type === "resume" ? `${documentId}${fileExtension}` : String(documentId),
    `lumora/documents/${ownerId}`,
  );

  try {
    const document = await Document.create({
      _id: documentId,
      ownerId,
      ownerRole,
      type,
      publicId: stored.publicId,
      url: stored.url,
      mimeType: file.mimetype,
      originalName: sanitizeFileName(file.originalname, fileExtension),
      sizeBytes: file.size,
      relatedEntity: relatedEntity
        ? {
          ...(relatedEntity.internshipId ? { internshipId: relatedEntity.internshipId } : {}),
          ...(relatedEntity.allocationId ? { allocationId: relatedEntity.allocationId } : {}),
        }
        : undefined,
    });

    if (type === "resume") {
      await StudentProfile.updateOne(
        { userId: ownerId },
        { $set: { resumeDocumentId: document._id, resumeAnalysisStatus: "pending", ignoredResumeSkills: [] }, $unset: { resumeParsed: 1, resumeAnalysisError: 1 } },
      );
    }

    return {
      id: String(document._id),
      type: document.type,
      originalName: document.originalName,
      mimeType: document.mimeType,
      sizeBytes: document.sizeBytes,
      createdAt: document.createdAt,
      downloadPath: `/documents/${document._id}/download`,
    };
  } catch (error) {
    try {
      await deletePrivateAsset(stored.publicId);
    } catch (cleanupError) {
      console.error("Could not remove orphaned private document", cleanupError);
    }
    throw error;
  }
}

export async function listMine(ownerId: string) {
  const documents = await Document.find({ ownerId })
    .select("type originalName mimeType sizeBytes createdAt")
    .sort({ createdAt: -1 })
    .lean();
  return documents.map((document) => ({
    id: String(document._id),
    type: document.type,
    originalName: document.originalName,
    mimeType: document.mimeType,
    sizeBytes: document.sizeBytes,
    createdAt: document.createdAt,
    downloadPath: `/documents/${document._id}/download`,
  }));
}

export async function getDownloadUrl(documentId: string, userId: string, role: Role) {
  const document = await Document.findById(documentId)
    .select("+url ownerId ownerRole type publicId originalName mimeType relatedEntity");
  if (!document) throw new AppError(404, "Document not found");
  if (document.type === "resume" && document.mimeType !== "application/pdf") {
    throw new AppError(422, "Only PDF resumes can be downloaded");
  }

  let allowed = String(document.ownerId) === userId || role === "admin";
  if (!allowed && role === "company" && document.type === "resume") {
    const company = await CompanyProfile.findOne({ userId }).select("_id").lean();
    const applications = await Application.find({
      resumeSnapshotDocumentId: document._id,
    }).select("internshipId").lean();
    const internshipIds = applications.map((application) => application.internshipId);
    allowed = Boolean(company && await Internship.exists({
      _id: { $in: internshipIds },
      companyId: company._id,
    }));
  }
  if (!allowed) throw new AppError(403, "You cannot access this document");

  const originalExtension = document.originalName.toLowerCase().match(/\.(pdf|docx)$/)?.[1];
  const fileExtension =
    document.mimeType === "application/pdf" || originalExtension === "pdf"
      ? ".pdf"
      : ".docx";
  const fileName = sanitizeFileName(document.originalName, fileExtension);
  return {
    url: privateDownloadUrl(document.publicId, fileName),
    fileName,
    mimeType: fileExtension === ".pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    expiresInSeconds: 600,
  };
}

export async function downloadResume(documentId: string, userId: string, role: Role) {
  const { url, fileName, mimeType } = await getDownloadUrl(documentId, userId, role);
  if (mimeType !== "application/pdf") throw new AppError(422, "Only PDF resumes can be downloaded here");
  let response: Response;
  try {
    let target = new URL(url);
    const signal = AbortSignal.timeout(20_000);
    for (let redirects = 0; ; redirects++) {
      if (target.protocol !== "https:" || !["api.cloudinary.com", "res.cloudinary.com"].includes(target.hostname) || target.port || target.username || target.password) {
        throw new AppError(502, "Private document storage returned an unsafe download URL");
      }
      response = await fetch(target, { redirect: "manual", signal });
      if (![301, 302, 303, 307, 308].includes(response.status)) break;
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location || redirects >= 3) throw new AppError(502, "Private document storage returned an invalid redirect");
      target = new URL(location, target);
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(502, "Private document storage is unavailable");
  }
  if (!response.ok || !response.body) throw new AppError(502, "Could not retrieve the private resume");
  const length = Number(response.headers.get("content-length"));
  if (length > MAX_PRIVATE_FILE_BYTES) {
    await response.body.cancel();
    throw new AppError(502, "Stored resume exceeds the size limit");
  }
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_PRIVATE_FILE_BYTES) {
        await reader.cancel();
        throw new AppError(502, "Stored resume exceeds the size limit");
      }
      chunks.push(Buffer.from(value));
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(502, "Could not read the private resume");
  }
  const content = Buffer.concat(chunks);
  if (content.subarray(0, 5).toString() !== "%PDF-") {
    throw new AppError(422, "Stored resume is not a valid PDF");
  }
  return { content, fileName };
}

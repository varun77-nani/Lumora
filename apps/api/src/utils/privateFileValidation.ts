import { extname } from "node:path";
import { AppError } from "./AppError.js";

export const MAX_PRIVATE_FILE_BYTES = 10 * 1024 * 1024;

export function assertPdf(file: Express.Multer.File): void {
  if (
    extname(file.originalname).toLowerCase() !== ".pdf"
    || file.mimetype !== "application/pdf"
    || file.buffer.subarray(0, 5).toString() !== "%PDF-"
  ) {
    throw new AppError(422, "Upload a valid PDF file");
  }
}

export function assertPdfOrDocx(file: Express.Multer.File): void {
  const extension = extname(file.originalname).toLowerCase();
  const isPdf = file.mimetype === "application/pdf"
    && extension === ".pdf"
    && file.buffer.subarray(0, 5).toString() === "%PDF-";
  const isDocx = file.mimetype === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    && extension === ".docx"
    && file.buffer[0] === 0x50
    && file.buffer[1] === 0x4b
    && file.buffer.includes(Buffer.from("word/document.xml"));
  if (!isPdf && !isDocx) {
    throw new AppError(422, "Upload a valid PDF or DOCX file");
  }
}

export function sanitizeFileName(
  fileName: string,
  expectedExtension?: ".pdf" | ".docx",
): string {
  const sanitized = fileName.replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, "_") || "file";
  const existingExtension = extname(sanitized)
    || (/^\.(pdf|docx)$/i.test(sanitized) ? sanitized : "");
  const extension = expectedExtension ?? existingExtension;
  const baseName = existingExtension
    ? sanitized.slice(0, -existingExtension.length)
    : sanitized;
  const maxBaseLength = Math.max(1, 255 - extension.length);
  return `${baseName.slice(0, maxBaseLength) || "file"}${extension}`;
}

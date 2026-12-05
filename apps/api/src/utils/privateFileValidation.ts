import { AppError } from "./AppError.js";

export const MAX_PRIVATE_FILE_BYTES = 10 * 1024 * 1024;

export function assertPdfOrDocx(file: Express.Multer.File): void {
  const isPdf = file.mimetype === "application/pdf"
    && file.buffer.subarray(0, 5).toString() === "%PDF-";
  const isDocx = file.mimetype === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    && file.buffer[0] === 0x50
    && file.buffer[1] === 0x4b
    && file.buffer.includes(Buffer.from("word/document.xml"));
  if (!isPdf && !isDocx) {
    throw new AppError(422, "Upload a valid PDF or DOCX file");
  }
}

export function sanitizeFileName(fileName: string): string {
  return fileName.replace(/[^\w .()-]/g, "_").slice(0, 255) || "file";
}

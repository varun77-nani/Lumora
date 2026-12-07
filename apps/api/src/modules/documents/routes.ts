import { Router, type RequestHandler } from "express";
import multer from "multer";
import { documentUploadSchema } from "@lumora/shared-validation";
import { authenticate } from "../../middleware/authenticate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { AppError } from "../../utils/AppError.js";
import * as service from "./service.js";
import { enqueueResumeAnalysis } from "../../jobs/aiReindex.js";
import { StudentProfile } from "../students/model.js";

const uploadFile = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 1,
    fields: 2,
    fieldSize: 64 * 1024,
    fieldNameSize: 100,
  },
}).single("file");

const receiveFile: RequestHandler = (req, res, next) => {
  uploadFile(req, res, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      const tooLarge = error.code === "LIMIT_FILE_SIZE";
      next(new AppError(
        tooLarge ? 413 : 422,
        tooLarge ? "Document must be smaller than 10 MB" : "Document upload contains invalid fields",
      ));
      return;
    }
    next(error);
  });
};

function parseMetadata(body: Record<string, unknown>) {
  let relatedEntity: unknown;
  if (body.relatedEntity) {
    if (typeof body.relatedEntity !== "string") {
      throw new AppError(422, "relatedEntity must be a JSON object");
    }
    try {
      relatedEntity = JSON.parse(body.relatedEntity);
    } catch {
      throw new AppError(422, "relatedEntity must be valid JSON");
    }
  }
  const result = documentUploadSchema.safeParse({
    type: body.type,
    relatedEntity,
  });
  if (!result.success) {
    const message = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new AppError(422, message);
  }
  return result.data;
}

export const documentRouter = Router();

documentRouter.post(
  "/",
  authenticate,
  receiveFile,
  asyncHandler(async (req, res) => {
    const metadata = parseMetadata(req.body as Record<string, unknown>);
    const document = await service.upload(
      req.user!.id,
      req.user!.role,
      req.file,
      metadata.type,
      metadata.relatedEntity,
    );
    if (metadata.type === "resume") {
      try {
        await enqueueResumeAnalysis({ documentId: document.id, studentId: req.user!.id });
      } catch {
        await StudentProfile.updateOne(
          { userId: req.user!.id, resumeDocumentId: document.id, resumeAnalysisStatus: "pending" },
          { $set: { resumeAnalysisStatus: "failed", resumeAnalysisError: "Could not queue resume analysis. Please try again." } },
        );
        throw new AppError(503, "Resume was saved, but analysis could not be queued. Retry from your profile.");
      }
    }
    res.status(201).json({ success: true, data: document });
  }),
);

documentRouter.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.listMine(req.user!.id) });
  }),
);

documentRouter.get(
  "/:id/content",
  authenticate,
  asyncHandler(async (req, res) => {
    const { content, fileName } = await service.downloadResume(req.params.id, req.user!.id, req.user!.role);
    res.set("Cache-Control", "private, no-store");
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Access-Control-Expose-Headers", "Content-Disposition");
    res.type("application/pdf");
    res.attachment(fileName);
    res.send(content);
  }),
);

documentRouter.get(
  "/:id/download",
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: await service.getDownloadUrl(req.params.id, req.user!.id, req.user!.role),
    });
  }),
);

import { Router, type RequestHandler } from "express";
import multer from "multer";
import { feedbackSchema, submissionSchema } from "@lumora/shared-validation";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { AppError } from "../../utils/AppError.js";
import { MAX_PRIVATE_FILE_BYTES } from "../../utils/privateFileValidation.js";
import * as service from "./service.js";

export const submissionRouter = Router();

const uploadFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PRIVATE_FILE_BYTES, files: 1, fields: 3, fieldSize: 64 * 1024, fieldNameSize: 100 },
}).single("file");

const receiveFile: RequestHandler = (req, res, next) => {
  if (!req.is("multipart/form-data")) return next();
  uploadFile(req, res, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      return next(new AppError(
        error.code === "LIMIT_FILE_SIZE" ? 413 : 422,
        error.code === "LIMIT_FILE_SIZE" ? "Document must be 10 MB or smaller" : "Document upload contains invalid fields",
      ));
    }
    next(error);
  });
};

submissionRouter.get(
  "/me",
  authenticate,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.listForStudent(req.user!.id) });
  }),
);

submissionRouter.get(
  "/mentor/me",
  authenticate,
  authorizeRoles("mentor"),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.listForMentor(req.user!.id) });
  }),
);

submissionRouter.post(
  "/task/:taskId",
  authenticate,
  authorizeRoles("student"),
  receiveFile,
  validateBody(submissionSchema),
  asyncHandler(async (req, res) => {
    const submission = await service.create(req.user!.id, req.params.taskId, req.body, req.file);
    res.status(201).json({ success: true, data: submission });
  }),
);

submissionRouter.get(
  "/:id/attachment/download",
  authenticate,
  authorizeRoles("student", "mentor"),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: await service.getAttachmentDownload(req.params.id, req.user!.id, req.user!.role),
    });
  }),
);

submissionRouter.patch(
  "/:id/feedback",
  authenticate,
  authorizeRoles("mentor"),
  validateBody(feedbackSchema),
  asyncHandler(async (req, res) => {
    const submission = await service.giveFeedback(req.user!.id, req.params.id, req.body);
    res.json({ success: true, data: submission });
  }),
);

import { Router, type RequestHandler } from "express";
import multer from "multer";
import { z } from "zod";
import { authenticate } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { AppError } from "../../utils/AppError.js";
import { MAX_PRIVATE_FILE_BYTES } from "../../utils/privateFileValidation.js";
import { announceConversation, emitChatMessage } from "../../sockets/index.js";
import * as service from "./service.js";

export const chatRouter = Router();
const uploadFile = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PRIVATE_FILE_BYTES,
    files: 1,
    fields: 1,
    fieldSize: 20000,
    fieldNameSize: 100,
  },
}).single("file");

const receiveAttachment: RequestHandler = (req, res, next) => {
  uploadFile(req, res, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      const tooLarge = error.code === "LIMIT_FILE_SIZE";
      next(new AppError(
        tooLarge ? 413 : 422,
        tooLarge ? "Chat files must be 10 MB or smaller" : "Chat attachment contains invalid fields",
      ));
      return;
    }
    next(error);
  });
};

chatRouter.get(
  "/",
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.listForUser(req.user!.id) });
  }),
);

chatRouter.get(
  "/contacts",
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: await service.listContacts(req.user!.id, req.user!.role),
    });
  }),
);

chatRouter.post(
  "/",
  authenticate,
  validateBody(z.object({
    participantIds: z.array(z.string().length(24)).min(1).max(9),
    title: z.string().trim().max(120).optional(),
  })),
  asyncHandler(async (req, res) => {
    const conversation = await service.createOrGet(
      req.user!.id,
      req.user!.role,
      req.body.participantIds,
      req.body.title,
    );
    announceConversation(String(conversation._id), conversation.participants.map(String));
    res.status(201).json({ success: true, data: conversation });
  }),
);

chatRouter.get(
  "/:id/messages",
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: await service.listMessages(req.params.id, req.user!.id),
    });
  }),
);

chatRouter.post(
  "/:id/messages",
  authenticate,
  validateBody(z.object({ content: z.string().trim().min(1).max(5000) })),
  asyncHandler(async (req, res) => {
    const message = await service.appendMessage(
      req.params.id,
      req.user!.id,
      req.body.content,
    );
    emitChatMessage(req.params.id, message);
    res.status(201).json({ success: true, data: message });
  }),
);

chatRouter.post(
  "/:id/messages/attachments",
  authenticate,
  receiveAttachment,
  asyncHandler(async (req, res) => {
    const body = z.object({
      content: z.string().trim().max(5000).optional().default(""),
    }).safeParse(req.body);
    if (!body.success) {
      const message = body.error.issues.map((issue) => issue.message).join("; ");
      throw new AppError(422, message);
    }
    const message = await service.appendAttachmentMessage(
      req.params.id,
      req.user!.id,
      body.data.content,
      req.file,
    );
    emitChatMessage(req.params.id, message);
    res.status(201).json({ success: true, data: message });
  }),
);

chatRouter.get(
  "/:id/messages/:messageId/attachments/:attachmentId/download",
  authenticate,
  asyncHandler(async (req, res) => {
    const result = await service.getAttachmentDownloadUrl(
      req.params.id,
      req.params.messageId,
      req.params.attachmentId,
      req.user!.id,
    );
    res.json({ success: true, data: result });
  }),
);

chatRouter.patch(
  "/:id/messages/:messageId/read",
  authenticate,
  asyncHandler(async (req, res) => {
    const message = await service.markMessageRead(
      req.params.id,
      req.params.messageId,
      req.user!.id,
    );
    res.json({ success: true, data: message });
  }),
);

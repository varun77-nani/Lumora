import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./service.js";

export const chatRouter = Router();

chatRouter.get(
  "/",
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.listForUser(req.user!.id) });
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
    res.status(201).json({ success: true, data: message });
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

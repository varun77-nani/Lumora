import { Router } from "express";
import { feedbackSchema, submissionSchema } from "@lumora/shared-validation";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./service.js";

export const submissionRouter = Router();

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
  validateBody(submissionSchema),
  asyncHandler(async (req, res) => {
    const submission = await service.create(req.user!.id, req.params.taskId, req.body);
    res.status(201).json({ success: true, data: submission });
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

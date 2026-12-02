import { Router } from "express";
import { z } from "zod";
import { applicationStatusSchema } from "@lumora/shared-validation";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./service.js";

export const applicationRouter = Router();

applicationRouter.post(
  "/",
  authenticate,
  authorizeRoles("student"),
  validateBody(z.object({
    internshipId: z.string().length(24),
    coverLetter: z.string().trim().max(3000).optional(),
  })),
  asyncHandler(async (req, res) => {
    const application = await service.apply(req.user!.id, req.body);
    res.status(201).json({ success: true, data: application });
  }),
);

applicationRouter.get(
  "/me",
  authenticate,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.listMine(req.user!.id) });
  }),
);

applicationRouter.get(
  "/internship/:internshipId",
  authenticate,
  authorizeRoles("company"),
  asyncHandler(async (req, res) => {
    const applications = await service.listForCompany(
      req.params.internshipId,
      req.user!.id,
    );
    res.json({ success: true, data: applications });
  }),
);

applicationRouter.patch(
  "/:applicationId/status",
  authenticate,
  authorizeRoles("company"),
  validateBody(z.object({
    internshipId: z.string().length(24),
    status: applicationStatusSchema,
    note: z.string().trim().max(500).optional(),
  })),
  asyncHandler(async (req, res) => {
    const application = await service.changeStatus(
      req.body.internshipId,
      req.params.applicationId,
      req.user!.id,
      req.body.status,
      req.body.note,
    );
    res.json({ success: true, data: application });
  }),
);

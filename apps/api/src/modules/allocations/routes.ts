import { Router } from "express";
import { z } from "zod";
import { allocationSchema } from "@lumora/shared-validation";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as certificateService from "../certificates/service.js";
import * as service from "./service.js";

export const allocationRouter = Router();

allocationRouter.post(
  "/",
  authenticate,
  authorizeRoles("company", "admin"),
  validateBody(allocationSchema.extend({
    applicationId: z.string().regex(/^[a-f\d]{24}$/i),
    mentorId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  })),
  asyncHandler(async (req, res) => {
    const allocation = await service.create(req.user!.id, req.body, req.user!.role as "company" | "admin");
    res.status(201).json({ success: true, data: allocation });
  }),
);

allocationRouter.get(
  "/selected",
  authenticate,
  authorizeRoles("admin"),
  asyncHandler(async (_req, res) => {
    res.json({ success: true, data: await service.listSelectedForAdmin() });
  }),
);

allocationRouter.patch(
  "/:id/mentor",
  authenticate,
  authorizeRoles("company"),
  validateBody(z.object({
    mentorId: z.string().regex(/^[a-f\d]{24}$/i).nullable(),
  })),
  asyncHandler(async (req, res) => {
    const allocation = await service.assignMentor(
      req.user!.id,
      req.params.id,
      req.body.mentorId,
    );
    res.json({ success: true, data: allocation });
  }),
);

allocationRouter.patch(
  "/:id/status",
  authenticate,
  authorizeRoles("company", "admin"),
  validateBody(z.object({ status: z.enum(["completed", "terminated"]) })),
  asyncHandler(async (req, res) => {
    const allocation = await service.updateStatus(
      req.user!.id,
      req.user!.role,
      req.params.id,
      req.body.status,
    );
    if (allocation.status === "completed") {
      await certificateService.generateIfEligible(String(allocation._id));
    }
    res.json({ success: true, data: allocation });
  }),
);

allocationRouter.get(
  "/me",
  authenticate,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.listForStudent(req.user!.id) });
  }),
);

allocationRouter.get(
  "/mentor/me",
  authenticate,
  authorizeRoles("mentor"),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.listForMentor(req.user!.id) });
  }),
);

allocationRouter.get(
  "/company/me",
  authenticate,
  authorizeRoles("company"),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.listForCompany(req.user!.id) });
  }),
);

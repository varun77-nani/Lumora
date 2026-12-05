import { Router } from "express";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./service.js";
import { createMilestoneSchema, updateMilestoneSchema } from "./validation.js";

export const milestoneRouter = Router();

milestoneRouter.get("/allocation/:allocationId", authenticate, authorizeRoles("student", "mentor"),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.list(req.params.allocationId, req.user!) });
  }));

milestoneRouter.post("/allocation/:allocationId", authenticate, authorizeRoles("mentor"),
  validateBody(createMilestoneSchema), asyncHandler(async (req, res) => {
    const milestone = await service.create(req.params.allocationId, req.user!.id, req.body);
    res.status(201).json({ success: true, data: milestone });
  }));

milestoneRouter.patch("/allocation/:allocationId/:id", authenticate, authorizeRoles("mentor"),
  validateBody(updateMilestoneSchema), asyncHandler(async (req, res) => {
    const milestone = await service.update(req.params.allocationId, req.params.id, req.user!.id, req.body);
    res.json({ success: true, data: milestone });
  }));

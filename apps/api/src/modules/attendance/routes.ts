import { Router } from "express";
import { z } from "zod";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./service.js";

export const attendanceRouter = Router();

attendanceRouter.post(
  "/check-in",
  authenticate,
  authorizeRoles("student"),
  validateBody(z.object({ allocationId: z.string().length(24) })),
  asyncHandler(async (req, res) => {
    const record = await service.checkIn(req.user!.id, req.body.allocationId);
    res.status(201).json({ success: true, data: record });
  }),
);

attendanceRouter.post(
  "/check-out",
  authenticate,
  authorizeRoles("student"),
  validateBody(z.object({ allocationId: z.string().length(24) })),
  asyncHandler(async (req, res) => {
    const record = await service.checkOut(req.user!.id, req.body.allocationId);
    res.json({ success: true, data: record });
  }),
);

attendanceRouter.get(
  "/allocation/:id",
  authenticate,
  authorizeRoles("student", "mentor", "company"),
  asyncHandler(async (req, res) => {
    const records = await service.listForAllocation(req.params.id, req.user!);
    res.json({ success: true, data: records });
  }),
);

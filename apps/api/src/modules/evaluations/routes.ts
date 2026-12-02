import { Router } from "express";
import { evaluationSchema } from "@lumora/shared-validation";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./service.js";

export const evaluationRouter = Router();

evaluationRouter.post(
  "/",
  authenticate,
  authorizeRoles("mentor"),
  validateBody(evaluationSchema),
  asyncHandler(async (req, res) => {
    const evaluation = await service.create(req.user!.id, req.body);
    res.status(201).json({ success: true, data: evaluation });
  }),
);

evaluationRouter.get(
  "/me",
  authenticate,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.listForStudent(req.user!.id) });
  }),
);

evaluationRouter.get(
  "/allocation/:id",
  authenticate,
  authorizeRoles("student", "mentor"),
  asyncHandler(async (req, res) => {
    const evaluations = await service.listForAllocation(req.params.id, req.user!);
    res.json({ success: true, data: evaluations });
  }),
);

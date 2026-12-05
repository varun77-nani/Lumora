import { Router } from "express";
import { createTaskSchema, updateTaskSchema } from "@lumora/shared-validation";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./service.js";
import { milestoneRouter } from "../milestones/routes.js";

export const taskRouter = Router();
taskRouter.use("/milestones", milestoneRouter);

taskRouter.get(
  "/me",
  authenticate,
  authorizeRoles("student", "mentor"),
  asyncHandler(async (req, res) => {
    const tasks = req.user!.role === "student"
      ? await service.listForStudent(req.user!.id)
      : await service.listForMentor(req.user!.id);
    res.json({ success: true, data: tasks });
  }),
);

taskRouter.get(
  "/allocation/:id",
  authenticate,
  authorizeRoles("student", "mentor", "company"),
  asyncHandler(async (req, res) => {
    const tasks = await service.listForAllocation(req.params.id, req.user!);
    res.json({ success: true, data: tasks });
  }),
);

taskRouter.post(
  "/",
  authenticate,
  authorizeRoles("mentor"),
  validateBody(createTaskSchema),
  asyncHandler(async (req, res) => {
    const task = await service.create(req.user!.id, req.body);
    res.status(201).json({ success: true, data: task });
  }),
);

taskRouter.patch(
  "/:id",
  authenticate,
  authorizeRoles("mentor"),
  validateBody(updateTaskSchema),
  asyncHandler(async (req, res) => {
    const task = await service.update(req.user!.id, req.params.id, req.body);
    res.json({ success: true, data: task });
  }),
);

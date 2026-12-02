import { Router } from "express";
import { studentProfileSchema } from "@lumora/shared-validation";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { AppError } from "../../utils/AppError.js";
import { StudentProfile } from "./model.js";

export const studentRouter = Router();

studentRouter.get(
  "/me",
  authenticate,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const profile = await StudentProfile.findOne({ userId: req.user!.id }).lean();
    if (!profile) throw new AppError(404, "Student profile not found");
    res.json({ success: true, data: profile });
  }),
);

studentRouter.put(
  "/me",
  authenticate,
  authorizeRoles("student"),
  validateBody(studentProfileSchema),
  asyncHandler(async (req, res) => {
    const update = { ...req.body };
    if (update.skills) {
      update.skills = update.skills.map((name: string) => ({ name, level: "intermediate" }));
    }
    const profile = await StudentProfile.findOneAndUpdate(
      { userId: req.user!.id },
      { $set: update },
      { new: true, runValidators: true },
    ).lean();
    if (!profile) throw new AppError(404, "Student profile not found");
    res.json({ success: true, data: profile });
  }),
);


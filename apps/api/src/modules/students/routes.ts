import { Router } from "express";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { AppError } from "../../utils/AppError.js";
import { StudentProfile } from "./model.js";
import { studentProfileUpdateSchema } from "./validation.js";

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
  validateBody(studentProfileUpdateSchema),
  asyncHandler(async (req, res) => {
    const update = { ...req.body };
    if (update.skills) {
      update.skills = update.skills.map((skill: string | { name: string; level: string }) =>
        typeof skill === "string" ? { name: skill, level: "intermediate" } : skill);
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

studentRouter.post(
  "/me/resume-analysis/retry",
  authenticate,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const profile = await StudentProfile.findOneAndUpdate(
      { userId: req.user!.id, resumeAnalysisStatus: "failed", resumeDocumentId: { $exists: true, $ne: null } },
      { $set: { resumeAnalysisStatus: "pending" }, $unset: { resumeAnalysisError: 1 } },
      { new: true },
    ).select("resumeDocumentId");
    if (!profile?.resumeDocumentId) throw new AppError(409, "Only a failed resume analysis can be retried");
    try {
      const { enqueueResumeAnalysis } = await import("../../jobs/aiReindex.js");
      await enqueueResumeAnalysis({ studentId: req.user!.id, documentId: String(profile.resumeDocumentId) }, true);
    } catch {
      await StudentProfile.updateOne(
        { userId: req.user!.id, resumeDocumentId: profile.resumeDocumentId, resumeAnalysisStatus: "pending" },
        { $set: { resumeAnalysisStatus: "failed", resumeAnalysisError: "Could not queue resume analysis. Please try again." } },
      );
      throw new AppError(503, "Could not queue resume analysis. Please try again.");
    }
    res.json({ success: true, data: { status: "pending" } });
  }),
);


import { Router } from "express";
import { z } from "zod";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { AppError } from "../../utils/AppError.js";
import { MentorProfile } from "./model.js";
import { CompanyProfile } from "../companies/model.js";

const mentorProfileSchema = z.object({
  designation: z.string().trim().max(120).optional(),
  expertise: z.array(z.string().trim().min(1).max(80)).max(100).optional(),
});

export const mentorRouter = Router();

mentorRouter.get(
  "/company",
  authenticate,
  authorizeRoles("company"),
  asyncHandler(async (req, res) => {
    const company = await CompanyProfile.findOne({ userId: req.user!.id })
      .select("_id")
      .lean();
    if (!company) throw new AppError(404, "Company profile not found");
    const mentors = await MentorProfile.find({ companyId: company._id })
      .populate("userId", "name email")
      .sort({ createdAt: -1 })
      .lean();
    res.json({ success: true, data: mentors });
  }),
);

mentorRouter.get(
  "/me",
  authenticate,
  authorizeRoles("mentor"),
  asyncHandler(async (req, res) => {
    const profile = await MentorProfile.findOne({ userId: req.user!.id }).lean();
    if (!profile) throw new AppError(404, "Mentor profile not found");
    res.json({ success: true, data: profile });
  }),
);

mentorRouter.put(
  "/me",
  authenticate,
  authorizeRoles("mentor"),
  validateBody(mentorProfileSchema),
  asyncHandler(async (req, res) => {
    const profile = await MentorProfile.findOneAndUpdate(
      { userId: req.user!.id },
      { $set: req.body },
      { new: true, runValidators: true },
    ).lean();
    if (!profile) throw new AppError(404, "Mentor profile not found");
    res.json({ success: true, data: profile });
  }),
);

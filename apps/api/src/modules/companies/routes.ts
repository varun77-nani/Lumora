import { Router } from "express";
import { companyProfileSchema } from "@lumora/shared-validation";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { AppError } from "../../utils/AppError.js";
import { CompanyProfile } from "./model.js";

export const companyRouter = Router();

companyRouter.get(
  "/me",
  authenticate,
  authorizeRoles("company"),
  asyncHandler(async (req, res) => {
    const profile = await CompanyProfile.findOne({ userId: req.user!.id }).lean();
    if (!profile) throw new AppError(404, "Company profile not found");
    res.json({ success: true, data: profile });
  }),
);

companyRouter.put(
  "/me",
  authenticate,
  authorizeRoles("company"),
  validateBody(companyProfileSchema),
  asyncHandler(async (req, res) => {
    const profile = await CompanyProfile.findOneAndUpdate(
      { userId: req.user!.id },
      { $set: req.body },
      { new: true, runValidators: true },
    ).lean();
    if (!profile) throw new AppError(404, "Company profile not found");
    res.json({ success: true, data: profile });
  }),
);

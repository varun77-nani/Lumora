import { Router } from "express";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { AppError } from "../../utils/AppError.js";
import * as service from "./service.js";

export const certificateRouter = Router();

certificateRouter.post(
  "/generate/:allocationId",
  authenticate,
  authorizeRoles("company", "admin"),
  asyncHandler(async (req, res) => {
    const certificate = await service.generate(
      req.params.allocationId,
      req.user!.id,
      req.user!.role,
    );
    res.status(202).json({ success: true, data: certificate });
  }),
);

certificateRouter.get(
  "/me",
  authenticate,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.listForStudent(req.user!.id) });
  }),
);

certificateRouter.get(
  "/:id/download",
  authenticate,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: await service.getDownloadUrl(req.params.id, req.user!.id),
    });
  }),
);

certificateRouter.get(
  "/verify/:hash",
  asyncHandler(async (req, res) => {
    if (!/^[a-f\d]{64}$/i.test(req.params.hash)) {
      throw new AppError(404, "Certificate not found");
    }
    res.json({ success: true, data: await service.verify(req.params.hash) });
  }),
);

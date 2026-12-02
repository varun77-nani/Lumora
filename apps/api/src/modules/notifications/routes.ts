import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./service.js";

export const notificationRouter = Router();

notificationRouter.get(
  "/",
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.listForUser(req.user!.id) });
  }),
);

notificationRouter.get(
  "/unread-count",
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: { count: await service.unreadCount(req.user!.id) } });
  }),
);

notificationRouter.patch(
  "/:id/read",
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.markRead(req.user!.id, req.params.id) });
  }),
);

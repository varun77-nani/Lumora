import { Router } from "express";
import {
  createInternshipSchema,
  updateInternshipSchema,
} from "@lumora/shared-validation";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./service.js";
import * as applicationService from "../applications/service.js";
import { AppError } from "../../utils/AppError.js";
import { searchSchema } from "./search.js";
import { z } from "zod";

const editInternshipSchema = updateInternshipSchema.extend({
  durationMonths: z.number().int().positive().max(36).nullable().optional(),
  stipendAmount: z.number().nonnegative().nullable().optional(),
});

export const internshipRouter = Router();

internshipRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const parsedQuery = searchSchema.safeParse(req.query);
    if (!parsedQuery.success) {
      const message = parsedQuery.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; ");
      throw new AppError(422, message);
    }
    const query = parsedQuery.data;
    const result = await service.listPublic(query);
    res.json({ success: true, data: result.items, meta: result.meta });
  }),
);

internshipRouter.get(
  "/mine",
  authenticate,
  authorizeRoles("company"),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.listMine(req.user!.id) });
  }),
);

internshipRouter.get(
  "/recommended",
  authenticate,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.json({ success: true, data: await service.recommendedForStudent(req.user!.id) });
  }),
);

internshipRouter.post(
  "/",
  authenticate,
  authorizeRoles("company"),
  validateBody(createInternshipSchema),
  asyncHandler(async (req, res) => {
    const internship = await service.create(req.user!.id, req.body);
    res.status(201).json({ success: true, data: internship });
  }),
);

internshipRouter.get(
  "/:id/skill-gap",
  authenticate,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: await service.skillGapForStudent(req.user!.id, req.params.id),
    });
  }),
);

internshipRouter.get(
  "/:id/applications",
  authenticate,
  authorizeRoles("company"),
  asyncHandler(async (req, res) => {
    const applications = await applicationService.listForCompany(
      req.params.id,
      req.user!.id,
    );
    res.json({ success: true, data: applications });
  }),
);

internshipRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.getPublic(req.params.id) });
  }),
);

internshipRouter.put(
  "/:id",
  authenticate,
  authorizeRoles("company"),
  validateBody(editInternshipSchema),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.update(req.user!.id, req.params.id, req.body) });
  }),
);

internshipRouter.delete(
  "/:id",
  authenticate,
  authorizeRoles("company"),
  asyncHandler(async (req, res) => {
    await service.remove(req.user!.id, req.params.id);
    res.status(204).send();
  }),
);

internshipRouter.patch(
  "/:id/publish",
  authenticate,
  authorizeRoles("company"),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.publish(req.user!.id, req.params.id) });
  }),
);

internshipRouter.patch(
  "/:id/close",
  authenticate,
  authorizeRoles("company"),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.close(req.user!.id, req.params.id) });
  }),
);

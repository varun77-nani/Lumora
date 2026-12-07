import { Router } from "express";
import { z } from "zod";
import { publicRoles, roleRequestStatuses } from "@lumora/shared-types";
import { revokeRoleSchema, reviewRoleRequestSchema } from "@lumora/shared-validation";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { AppError } from "../../utils/AppError.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./service.js";

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  skip: z.coerce.number().int().min(0).default(0),
  role: z.enum(["student", "company", "mentor", "admin"]).optional(),
  status: z.enum(["active", "suspended"]).optional(),
  search: z.string().trim().max(120).optional(),
});

export const adminRouter = Router();
adminRouter.use(authenticate, authorizeRoles("admin"));

function parseQuery<S extends z.ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const message = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new AppError(422, message);
  }
  return result.data;
}

function requireObjectId(id: string, label: string): string {
  if (!/^[a-f\d]{24}$/i.test(id)) throw new AppError(400, `Invalid ${label} ID`);
  return id;
}

function requirePublicRole(role: string) {
  if (!publicRoles.includes(role as (typeof publicRoles)[number])) {
    throw new AppError(400, "Invalid role");
  }
  return role as (typeof publicRoles)[number];
}

adminRouter.get(
  "/users",
  asyncHandler(async (req, res) => {
    const query = parseQuery(listQuerySchema, req.query);
    res.json({ success: true, data: await service.listUsers(query) });
  }),
);

adminRouter.get(
  "/role-requests",
  asyncHandler(async (req, res) => {
    const query = parseQuery(listQuerySchema.extend({
      status: z.enum(roleRequestStatuses).default("pending"),
    }), req.query);
    res.json({
      success: true,
      data: await service.listRoleRequests(query.status, query.limit, query.skip),
    });
  }),
);

adminRouter.patch(
  "/role-requests/:id/review",
  validateBody(reviewRoleRequestSchema),
  asyncHandler(async (req, res) => {
    const result = await service.reviewRoleRequest(
      req.user!.id,
      requireObjectId(req.params.id, "role request"),
      req.body.decision,
      req.body.reviewNote,
    );
    res.json({ success: true, data: result });
  }),
);

adminRouter.patch(
  "/users/:id/status",
  validateBody(z.object({ status: z.enum(["active", "suspended"]) })),
  asyncHandler(async (req, res) => {
    const user = await service.updateUserStatus(
      req.user!.id,
      requireObjectId(req.params.id, "user"),
      req.body.status,
    );
    res.json({ success: true, data: user });
  }),
);

adminRouter.delete(
  "/users/:id/roles/:role",
  validateBody(revokeRoleSchema),
  asyncHandler(async (req, res) => {
    const result = await service.revokeUserRole(
      req.user!.id,
      requireObjectId(req.params.id, "user"),
      requirePublicRole(req.params.role),
      req.body.reason,
    );
    res.json({ success: true, data: result });
  }),
);

adminRouter.get(
  "/users/:id/role-audit",
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: await service.listRoleAudit(requireObjectId(req.params.id, "user")),
    });
  }),
);

adminRouter.get(
  "/companies",
  asyncHandler(async (req, res) => {
    const query = parseQuery(listQuerySchema.pick({ limit: true, skip: true }), req.query);
    res.json({ success: true, data: await service.listCompanies(query.limit, query.skip) });
  }),
);

adminRouter.patch(
  "/companies/:id/verification",
  validateBody(z.object({
    verificationStatus: z.enum(["pending", "verified", "rejected"]),
  })),
  asyncHandler(async (req, res) => {
    const company = await service.updateCompanyVerification(
      requireObjectId(req.params.id, "company"),
      req.body.verificationStatus,
    );
    res.json({ success: true, data: company });
  }),
);

adminRouter.get(
  "/mentors",
  asyncHandler(async (req, res) => {
    const query = parseQuery(listQuerySchema.pick({ limit: true, skip: true }), req.query);
    res.json({ success: true, data: await service.listMentors(query.limit, query.skip) });
  }),
);

adminRouter.patch(
  "/mentors/:id/company",
  validateBody(z.object({ companyId: z.string().regex(/^[a-f\d]{24}$/i).nullable() })),
  asyncHandler(async (req, res) => {
    const mentor = await service.assignMentorCompany(
      requireObjectId(req.params.id, "mentor"),
      req.body.companyId,
    );
    res.json({ success: true, data: mentor });
  }),
);

adminRouter.get(
  "/internships",
  asyncHandler(async (req, res) => {
    const query = parseQuery(listQuerySchema.pick({ limit: true, skip: true }), req.query);
    res.json({ success: true, data: await service.listInternships(query.limit, query.skip) });
  }),
);

adminRouter.patch(
  "/internships/:id/status",
  validateBody(z.object({ status: z.enum(["draft", "published", "closed"]) })),
  asyncHandler(async (req, res) => {
    const internship = await service.updateInternshipStatus(
      requireObjectId(req.params.id, "internship"),
      req.body.status,
    );
    res.json({ success: true, data: internship });
  }),
);

adminRouter.get(
  "/applications",
  asyncHandler(async (req, res) => {
    const query = parseQuery(listQuerySchema.pick({ limit: true, skip: true }), req.query);
    res.json({ success: true, data: await service.listApplications(query.limit, query.skip) });
  }),
);

adminRouter.get(
  "/allocations",
  asyncHandler(async (req, res) => {
    const query = parseQuery(listQuerySchema.pick({ limit: true, skip: true }), req.query);
    res.json({ success: true, data: await service.listAllocations(query.limit, query.skip) });
  }),
);

adminRouter.patch(
  "/allocations/:id/status",
  validateBody(z.object({ status: z.enum(["active", "completed", "terminated"]) })),
  asyncHandler(async (req, res) => {
    const allocation = await service.updateAllocationStatus(
      requireObjectId(req.params.id, "allocation"),
      req.body.status,
    );
    res.json({ success: true, data: allocation });
  }),
);

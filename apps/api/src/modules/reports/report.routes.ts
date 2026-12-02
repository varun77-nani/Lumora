import { Router } from "express";
import { z } from "zod";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { AppError } from "../../utils/AppError.js";
import { Application } from "../applications/model.js";
import { CompanyProfile } from "../companies/model.js";
import { Internship } from "../internships/model.js";

export const reportRouter = Router();

function csvCell(value: unknown): string {
  let text = String(value ?? "");
  if (/^[\t\r ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

reportRouter.get(
  "/applications",
  authenticate,
  authorizeRoles("admin", "company"),
  asyncHandler(async (req, res) => {
    const query = z.object({ format: z.enum(["csv"]).default("csv") }).safeParse(req.query);
    if (!query.success) throw new AppError(422, "Supported report format is csv");

    let internshipIds: unknown[] | undefined;
    if (req.user!.role === "company") {
      const company = await CompanyProfile.findOne({ userId: req.user!.id }).select("_id").lean();
      internshipIds = company
        ? await Internship.find({ companyId: company._id }).distinct("_id")
        : [];
    }

    const applications = await Application.find(
      internshipIds ? { internshipId: { $in: internshipIds } } : {},
    )
      .populate<{
        studentId: { name: string; email: string };
        internshipId: { title: string };
      }>("studentId", "name email")
      .sort({ createdAt: -1 })
      .limit(10_000)
      .lean();

    const rows = [
      ["Student", "Email", "Internship", "Status", "Applied At"],
      ...applications.map((application) => {
        return [
          application.studentId.name,
          application.studentId.email,
          application.internshipId.title,
          application.status,
          application.createdAt.toISOString(),
        ];
      }),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    res
      .type("text/csv")
      .attachment("lumora-applications.csv")
      .send(csv);
  }),
);

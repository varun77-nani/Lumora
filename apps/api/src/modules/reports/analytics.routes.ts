import { Router } from "express";
import { authenticate, authorizeRoles } from "../../middleware/authenticate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { Application } from "../applications/model.js";
import { Allocation } from "../allocations/model.js";
import { Attendance } from "../attendance/model.js";
import { CompanyProfile } from "../companies/model.js";
import { Evaluation } from "../evaluations/model.js";
import { Internship } from "../internships/model.js";
import { Submission } from "../submissions/model.js";
import { Task } from "../tasks/model.js";
import { MentorProfile } from "../mentors/model.js";
import { User } from "../users/model.js";
import { AppError } from "../../utils/AppError.js";

export const analyticsRouter = Router();

function countUsersWithRole(role: "student" | "company" | "mentor") {
  return User.countDocuments({
    $or: [
      { roles: role },
      { roles: { $exists: false }, role },
    ],
  });
}

analyticsRouter.get(
  "/student",
  authenticate,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const [applications, allocations, attendanceDays] = await Promise.all([
      Application.countDocuments({ studentId: req.user!.id }),
      Allocation.find({ studentId: req.user!.id }).select("_id status").lean(),
      Attendance.countDocuments({ studentId: req.user!.id, status: "present" }),
    ]);
    const allocationIds = allocations.map((allocation) => allocation._id);
    const [tasksTotal, tasksCompleted] = allocationIds.length
      ? await Promise.all([
        Task.countDocuments({ allocationId: { $in: allocationIds } }),
        Task.countDocuments({ allocationId: { $in: allocationIds }, status: "reviewed" }),
      ])
      : [0, 0];

    res.json({
      success: true,
      data: {
        applications,
        activeInternships: allocations.filter((allocation) => allocation.status === "active").length,
        tasksTotal,
        tasksCompleted,
        attendanceDays,
        completionRate: tasksTotal ? Math.round((tasksCompleted / tasksTotal) * 100) : 0,
      },
    });
  }),
);

analyticsRouter.get(
  "/company",
  authenticate,
  authorizeRoles("company"),
  asyncHandler(async (req, res) => {
    const company = await CompanyProfile.findOne({ userId: req.user!.id }).select("_id").lean();
    if (!company) throw new AppError(404, "Company profile not found");
    const internshipIds = await Internship.find({ companyId: company._id }).distinct("_id");
    const [internships, applicationsByStatus, activeInterns] = await Promise.all([
      Internship.countDocuments({ companyId: company?._id }),
      Application.aggregate([
        { $match: { internshipId: { $in: internshipIds } } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      Allocation.countDocuments({ companyId: company?._id, status: "active" }),
    ]);
    res.json({ success: true, data: { internships, applicationsByStatus, activeInterns } });
  }),
);

analyticsRouter.get(
  "/mentor",
  authenticate,
  authorizeRoles("mentor"),
  asyncHandler(async (req, res) => {
    const allocations = await Allocation.find({ mentorId: req.user!.id, status: "active" })
      .select("_id")
      .lean();
    const allocationIds = allocations.map((allocation) => allocation._id);
    const taskIds = allocationIds.length
      ? await Task.find({ allocationId: { $in: allocationIds } }).distinct("_id")
      : [];
    const [tasks, pendingReviews, evaluations] = await Promise.all([
      Task.countDocuments({ allocationId: { $in: allocationIds } }),
      taskIds.length ? Submission.countDocuments({ taskId: { $in: taskIds }, status: "pending" }) : 0,
      Evaluation.countDocuments({ mentorId: req.user!.id }),
    ]);
    res.json({
      success: true,
      data: { activeInterns: allocations.length, tasks, pendingReviews, evaluations },
    });
  }),
);

analyticsRouter.get(
  "/admin",
  authenticate,
  authorizeRoles("admin"),
  asyncHandler(async (_req, res) => {
    const [
      users,
      students,
      companies,
      mentors,
      internships,
      applications,
      activeAllocations,
      pendingCompanies,
      unassignedMentors,
    ] = await Promise.all([
      User.countDocuments(),
      countUsersWithRole("student"),
      countUsersWithRole("company"),
      countUsersWithRole("mentor"),
      Internship.countDocuments(),
      Application.countDocuments(),
      Allocation.countDocuments({ status: "active" }),
      CompanyProfile.countDocuments({ verificationStatus: "pending" }),
      MentorProfile.countDocuments({
        $or: [{ companyId: { $exists: false } }, { companyId: null }],
      }),
    ]);
    res.json({
      success: true,
      data: {
        users,
        students,
        companies,
        mentors,
        internships,
        applications,
        activeAllocations,
        pendingCompanies,
        unassignedMentors,
      },
    });
  }),
);

import type { z } from "zod";
import { createInternshipSchema, updateInternshipSchema } from "@lumora/shared-validation";
import { Application } from "../applications/model.js";
import { CompanyProfile } from "../companies/model.js";
import { StudentProfile } from "../students/model.js";
import { Internship } from "./model.js";
import { aiClient } from "../../integrations/aiClient.js";
import { AppError } from "../../utils/AppError.js";
import { publicSearchFilter, type InternshipSearch } from "./search.js";

type CreateInput = z.infer<typeof createInternshipSchema>;
type UpdateInput = Omit<z.infer<typeof updateInternshipSchema>, "durationMonths" | "stipendAmount"> & {
  durationMonths?: number | null;
  stipendAmount?: number | null;
};

function combinedStudentSkills(profile: {
  skills?: { name: string; level: string }[];
  ignoredResumeSkills?: string[];
  resumeParsed?: { skills?: string[] };
}): { name: string; level: string }[] {
  const normalize = (value: string) => {
    const key = value.trim().toLowerCase().replace(/\s+/g, " ").replace(/\.+$/, "");
    if (/^react[.\s-]*js$/.test(key)) return "react";
    if (/^node[.\s-]*js$/.test(key)) return "node.js";
    if (/^express[.\s-]*js$/.test(key)) return "express";
    if (/^mongo[.\s-]*db$/.test(key)) return "mongodb";
    const aliases: Record<string, string> = {
      "react.js": "react", reactjs: "react", node: "node.js", nodejs: "node.js",
      js: "javascript", ts: "typescript", "express.js": "express",
      mongo: "mongodb", postgres: "postgresql",
    };
    return aliases[key] ?? key;
  };
  const skills: { name: string; level: string }[] = [];
  const knownSkills = new Set<string>();
  for (const skill of profile.skills ?? []) {
    const key = normalize(skill.name);
    if (key && !knownSkills.has(key)) {
      skills.push(skill);
      knownSkills.add(key);
    }
  }
  const ignoredSkills = new Set((profile.ignoredResumeSkills ?? []).map(normalize));
  for (const name of profile.resumeParsed?.skills ?? []) {
    const normalized = name.trim();
    const key = normalize(normalized);
    if (normalized && !knownSkills.has(key) && !ignoredSkills.has(key)) {
      skills.push({ name: normalized, level: "intermediate" });
      knownSkills.add(key);
    }
  }
  return skills;
}

async function companyForUser(userId: string) {
  const company = await CompanyProfile.findOne({ userId }).select("_id verificationStatus").lean();
  if (!company) throw new AppError(404, "Company profile not found");
  return company;
}

async function ownedInternship(id: string, userId: string) {
  const company = await companyForUser(userId);
  const internship = await Internship.findById(id);
  if (!internship) throw new AppError(404, "Internship not found");
  if (String(internship.companyId) !== String(company._id)) {
    throw new AppError(403, "You do not own this internship");
  }
  return internship;
}

export async function create(userId: string, data: CreateInput) {
  if (data.deadline <= new Date()) throw new AppError(422, "Deadline must be in the future");
  const company = await companyForUser(userId);
  return Internship.create({ ...data, companyId: company._id });
}

export async function update(userId: string, id: string, data: UpdateInput) {
  const internship = await ownedInternship(id, userId);
  if (data.deadline && data.deadline <= new Date()) {
    throw new AppError(422, "Deadline must be in the future");
  }
  const { durationMonths, stipendAmount, ...otherFields } = data;
  Object.assign(internship, otherFields);
  if (durationMonths !== undefined) internship.durationMonths = durationMonths ?? undefined;
  if (stipendAmount !== undefined) internship.stipendAmount = stipendAmount ?? undefined;
  await internship.save();
  return internship;
}

export async function remove(userId: string, id: string): Promise<void> {
  const internship = await ownedInternship(id, userId);
  if (await Application.exists({ internshipId: internship._id })) {
    throw new AppError(409, "Internships with applications cannot be deleted; close the listing instead");
  }
  await internship.deleteOne();
}

export async function publish(userId: string, id: string) {
  const internship = await ownedInternship(id, userId);
  const company = await companyForUser(userId);
  if (company.verificationStatus !== "verified") {
    throw new AppError(403, "Your company must be verified before publishing internships");
  }
  if (internship.deadline <= new Date()) throw new AppError(422, "Deadline must be in the future");
  internship.status = "published";
  await internship.save();
  return internship;
}

export async function close(userId: string, id: string) {
  const internship = await ownedInternship(id, userId);
  internship.status = "closed";
  await internship.save();
  return internship;
}

export async function listPublic(input: InternshipSearch) {
  const filter = publicSearchFilter(input);

  const [items, total] = await Promise.all([
    Internship.find(filter)
      .sort(input.sort === "stipend" ? { stipendAmount: -1, createdAt: -1, _id: -1 } : { createdAt: -1, _id: -1 })
      .skip((input.page - 1) * input.limit)
      .limit(input.limit)
      .lean(),
    Internship.countDocuments(filter),
  ]);
  return { items, meta: { page: input.page, limit: input.limit, total } };
}

export async function getPublic(id: string) {
  const internship = await Internship.findOne({
    _id: id,
    status: "published",
    deadline: { $gt: new Date() },
  }).lean();
  if (!internship) throw new AppError(404, "Internship not found");
  return internship;
}

export async function recommendedForStudent(userId: string) {
  const [profile, internships, applications] = await Promise.all([
    StudentProfile.findOne({ userId }).lean(),
    Internship.find({ status: "published", deadline: { $gt: new Date() } })
      .sort({ createdAt: -1, _id: -1 })
      .lean(),
    Application.find({ studentId: userId }).select("internshipId").lean(),
  ]);
  if (!profile) throw new AppError(404, "Student profile not found");
  const applied = new Set(applications.map((application) => String(application.internshipId)));
  const available = internships.filter((internship) => !applied.has(String(internship._id)));
  if (available.length === 0) return [];

  const parsed = profile.resumeAnalysisStatus === "completed" || !profile.resumeAnalysisStatus
    ? profile.resumeParsed : undefined;
  const candidate = {
    skills: combinedStudentSkills({ ...profile, resumeParsed: parsed }),
    ignoredResumeSkills: profile.ignoredResumeSkills,
    manualSkills: profile.skills,
    interests: [...(parsed?.interests ?? []), ...(profile.interests ?? [])],
    experience: profile.experience,
    certifications: profile.certifications,
    resumeParsed: { education: parsed?.education, experience: parsed?.experience, projects: parsed?.projects, certifications: parsed?.certifications, achievements: parsed?.achievements },
    preferredModes: profile.preferredModes,
    preferredLocations: profile.preferredLocations,
    branch: profile.branch,
    degree: profile.degree,
    cgpa: profile.cgpa,
    graduationYear: profile.graduationYear,
  };
  const matches = [];
  for (let offset = 0; offset < available.length; offset += 100) {
    const batch = available.slice(offset, offset + 100);
    const batchMatches = await aiClient.match(candidate, batch);
    const batchIds = new Set(batch.map((item) => String(item._id)));
    const seen = new Set<string>();
    for (const match of batchMatches) {
      if (!batchIds.has(match.internship_id) || seen.has(match.internship_id)) {
        throw new AppError(502, "Matching service returned inconsistent internship results");
      }
      seen.add(match.internship_id);
    }
    for (const listing of batch) {
      const eligibility = listing.eligibility;
      if (!seen.has(String(listing._id)) && !eligibility?.degrees?.length && !eligibility?.branches?.length
        && eligibility?.minCGPA == null && !eligibility?.graduationYears?.length) {
        throw new AppError(502, "Matching service omitted an unrestricted internship");
      }
    }
    matches.push(...batchMatches);
  }
  const companies = await CompanyProfile.find({ _id: { $in: available.map((item) => item.companyId) } })
    .select("companyName").lean();
  const companyNames = new Map(companies.map((company) => [String(company._id), company.companyName]));
  const byId = new Map(matches.map((match) => [match.internship_id, match]));
  return available
    .map((internship) => ({
      internship,
      companyName: companyNames.get(String(internship.companyId)) ?? null,
      match: byId.get(String(internship._id)) ?? null,
    }))
    .filter((entry) => entry.match !== null)
    .sort((left, right) => (right.match?.score ?? 0) - (left.match?.score ?? 0));
}

export async function skillGapForStudent(userId: string, internshipId: string) {
  const [profile, internship] = await Promise.all([
    StudentProfile.findOne({ userId }).select("skills ignoredResumeSkills resumeAnalysisStatus resumeParsed.skills").lean(),
    getPublic(internshipId),
  ]);
  if (!profile) throw new AppError(404, "Student profile not found");
  const parsed = profile.resumeAnalysisStatus === "completed" || !profile.resumeAnalysisStatus ? profile.resumeParsed : undefined;
  const studentSkills = combinedStudentSkills({ ...profile, resumeParsed: parsed }).map((skill) => skill.name);
  return aiClient.skillGap(studentSkills, internship.requiredSkills);
}

export async function listMine(userId: string) {
  const company = await companyForUser(userId);
  return Internship.find({ companyId: company._id }).sort({ createdAt: -1 }).lean();
}

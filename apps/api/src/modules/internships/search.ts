import { z } from "zod";

export const searchSchema = z.object({
  q: z.string().trim().max(160).optional(),
  search: z.string().trim().max(160).optional(),
  domain: z.string().trim().max(120).optional(),
  location: z.string().trim().max(160).optional(),
  mode: z.enum(["remote", "onsite", "hybrid"]).optional(),
  durationMonths: z.coerce.number().int().min(1).max(36).optional(),
  minimumStipend: z.coerce.number().finite().nonnegative().optional(),
  skill: z.string().trim().max(80).optional(),
  sort: z.enum(["latest", "stipend"]).default("latest"),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type InternshipSearch = z.infer<typeof searchSchema>;

function literalRegex(value: string) {
  return { $regex: value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
}

export function publicSearchFilter(input: InternshipSearch, now = new Date()): Record<string, unknown> {
  const filter: Record<string, unknown> = {
    status: "published",
    deadline: { $gt: now },
  };
  if (input.q) filter.$text = { $search: input.q };
  if (input.search) {
    filter.$expr = {
      $regexMatch: {
        input: {
          $concat: [
            { $ifNull: ["$title", ""] }, " ", { $ifNull: ["$domain", ""] }, " ",
            { $ifNull: ["$description", ""] }, " ",
            { $reduce: {
              input: { $ifNull: ["$requiredSkills", []] },
              initialValue: "",
              in: { $concat: ["$$value", { $cond: [{ $eq: ["$$value", ""] }, "", " "] }, "$$this"] },
            } },
          ],
        },
        regex: literalRegex(input.search).$regex,
        options: "i",
      },
    };
  }
  if (input.domain) filter.domain = input.domain;
  if (input.location) filter.location = literalRegex(input.location);
  if (input.mode) filter.mode = input.mode;
  if (input.durationMonths !== undefined) filter.durationMonths = input.durationMonths;
  if (input.minimumStipend !== undefined) filter.stipendAmount = { $gte: input.minimumStipend };
  if (input.skill) filter.requiredSkills = literalRegex(input.skill);
  return filter;
}

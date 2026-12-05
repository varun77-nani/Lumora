import { z } from "zod";

const dueDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Invalid date");

const fields = {
  title: z.string().trim().min(1).max(200),
  dueDate,
  completed: z.boolean(),
};

export const createMilestoneSchema = z.object({
  title: fields.title,
  dueDate: fields.dueDate,
}).strict();

export const updateMilestoneSchema = z.object(fields).partial().strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field");

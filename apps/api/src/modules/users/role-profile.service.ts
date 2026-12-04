import type { ClientSession } from "mongoose";
import { CompanyProfile } from "../companies/model.js";
import { MentorProfile } from "../mentors/model.js";
import { StudentProfile } from "../students/model.js";
import type { PublicRole } from "@lumora/shared-types";

export async function ensureRoleProfile(
  userId: unknown,
  name: string,
  role: PublicRole,
  session?: ClientSession,
): Promise<void> {
  const options = { upsert: true, ...(session ? { session } : {}) };
  if (role === "student") {
    await StudentProfile.updateOne(
      { userId },
      { $setOnInsert: { userId } },
      options,
    );
  } else if (role === "company") {
    await CompanyProfile.updateOne(
      { userId },
      { $setOnInsert: { userId, companyName: name, verificationStatus: "pending" } },
      options,
    );
  } else if (role === "mentor") {
    await MentorProfile.updateOne(
      { userId },
      { $setOnInsert: { userId } },
      options,
    );
  }
}


import "dotenv/config";
import mongoose from "mongoose";
import { roles } from "@lumora/shared-types";
import { User } from "../src/modules/users/model.js";

async function migrateLegacyUserRoles(): Promise<void> {
  const uri = process.env.LUMORA_MONGO_URI;
  if (!uri) throw new Error("Set LUMORA_MONGO_URI before running the role migration.");

  await mongoose.connect(uri);
  const result = await User.collection.updateMany(
    {
      role: { $in: [...roles] },
      $or: [
        { roles: { $exists: false } },
        { roles: null },
        { roles: { $size: 0 } },
      ],
    },
    [{ $set: { roles: ["$role"] } }],
  );

  console.info(
    `Role migration complete: ${result.modifiedCount} user record(s) updated; no accounts or profiles were replaced.`,
  );
}

migrateLegacyUserRoles()
  .catch((error: unknown) => {
    console.error("Could not migrate legacy user roles:", error);
    process.exitCode = 1;
  })
  .finally(async () => mongoose.disconnect());

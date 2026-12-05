import { Queue, Worker } from "bullmq";
import { redis } from "../config/redis.js";
import { Allocation } from "../modules/allocations/model.js";
import { Task } from "../modules/tasks/model.js";
import { emitToUser } from "../sockets/index.js";
import {
  attendanceWindow, remindAttendance, remindTask,
} from "./reminder-logic.js";
import { ensureReminderIndex } from "./reminder-persistence.js";
import { makeReminderStore } from "./reminder-store.js";

const queue = new Queue("lumora-reminders", { connection: redis });
queue.on("error", (error) => console.error("Reminder queue error", error));

const store = makeReminderStore(emitToUser);

async function scan(): Promise<void> {
  const errors: unknown[] = [];
  const now = new Date();
  const tasks = Task.find({
    status: { $in: ["assigned", "in-progress"] },
    deadline: { $gt: now, $lte: new Date(now.getTime() + 24 * 60 * 60 * 1000) },
  }).select("_id").lean().cursor();
  for await (const task of tasks) {
    try {
      await remindTask(String(task._id), store);
    } catch (error) {
      console.error(`Task reminder failed for ${task._id}`, error);
      errors.push(error);
    }
  }
  if (attendanceWindow(new Date())) {
    const allocations = Allocation.find({ status: "active" }).select("_id").lean().cursor();
    for await (const allocation of allocations) {
      try {
        await remindAttendance(String(allocation._id), store);
      } catch (error) {
        console.error(`Attendance reminder failed for ${allocation._id}`, error);
        errors.push(error);
      }
    }
  }
  if (errors.length) throw new AggregateError(errors, `${errors.length} reminder(s) failed`);
}

export async function startReminderWorker(): Promise<() => Promise<void>> {
  // Production disables Mongoose auto-indexing; fail startup if deduplication cannot be enforced.
  await ensureReminderIndex();
  const worker = new Worker("lumora-reminders", scan, { connection: redis.duplicate() });
  worker.on("failed", (job, error) => console.error(`Reminder scan ${job?.id ?? "unknown"} failed`, error));
  worker.on("error", (error) => console.error("Reminder worker error", error));

  let pending = false;
  const schedule = async () => {
    if (pending) return;
    pending = true;
    try {
      await queue.add("scan", {}, {
        jobId: `scan-${Math.floor(Date.now() / 60_000)}`,
        attempts: 4,
        backoff: { type: "exponential", delay: 1_000 },
        removeOnComplete: 1000,
        removeOnFail: 5000,
      });
    } finally {
      pending = false;
    }
  };
  try {
    await schedule();
  } catch (error) {
    await worker.close();
    await queue.close();
    throw error;
  }
  const timer = setInterval(() => {
    void schedule().catch((error: unknown) => console.error("Could not enqueue reminder scan", error));
  }, 60_000);
  return async () => {
    clearInterval(timer);
    await worker.close();
    await queue.close();
  };
}

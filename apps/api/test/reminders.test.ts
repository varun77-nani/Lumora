import assert from "node:assert/strict";
import test from "node:test";
import mongoose, { Types } from "mongoose";
import { Notification } from "../src/modules/notifications/model.js";
import { Allocation } from "../src/modules/allocations/model.js";
import { Attendance } from "../src/modules/attendance/model.js";
import { Submission } from "../src/modules/submissions/model.js";
import { Task } from "../src/modules/tasks/model.js";
import { User } from "../src/modules/users/model.js";
import { createReminder, ensureReminderIndex } from "../src/jobs/reminder-persistence.js";
import { makeReminderStore } from "../src/jobs/reminder-store.js";
import {
  attendanceDay, attendanceWindow, remindAttendance, remindTask, taskDueForReminder,
  type Reminder, type ReminderStore,
} from "../src/jobs/reminder-logic.js";

const now = new Date("2026-12-07T03:30:00.000Z"); // Monday, 09:00 Kolkata

function fixture() {
  const reminders: Reminder[] = [];
  const state = {
    task: { id: "task", allocationId: "allocation", title: "Work", status: "assigned", deadline: new Date(now.getTime() + 86_400_000) },
    allocation: { id: "allocation", studentId: "student", status: "active" },
    active: true,
    submitted: false,
    checkedIn: false,
  };
  const store: ReminderStore = {
    async task() { return state.task; },
    async allocation() { return state.allocation; },
    async activeStudent() { return state.active; },
    async submitted() { return state.submitted; },
    async checkedIn(_studentId, day) {
      assert.equal(day.toISOString(), "2026-12-07T00:00:00.000Z");
      return state.checkedIn;
    },
    async create(reminder) { reminders.push(reminder); },
  };
  return { state, store, reminders };
}

test("attendance window is weekday Kolkata time but the attendance date remains UTC", () => {
  assert.equal(attendanceWindow(new Date("2026-12-07T03:29:59Z")), false);
  assert.equal(attendanceWindow(now), true);
  assert.equal(attendanceWindow(new Date("2026-12-05T03:30:00Z")), false);
  assert.equal(attendanceWindow(new Date("2026-12-06T20:00:00Z")), false);
  assert.equal(attendanceDay(new Date("2026-12-07T18:45:00Z")).toISOString(), "2026-12-07T00:00:00.000Z");
});

test("task reminders are due only while future and at most 24 hours away", () => {
  assert.equal(taskDueForReminder(new Date(now.getTime() + 86_400_001), now), false);
  assert.equal(taskDueForReminder(new Date(now.getTime() + 86_400_000), now), true);
  assert.equal(taskDueForReminder(new Date(now.getTime() + 1), now), true);
  assert.equal(taskDueForReminder(now, now), false);
});

test("task reminder checks eligibility, submission, and rechecks the deadline before creation", async () => {
  const { state, store, reminders } = fixture();
  await remindTask("task", store, () => now);
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].key, `task:task:student:${state.task.deadline.toISOString()}`);
  state.task.status = "submitted";
  await remindTask("task", store, () => now);
  state.task.status = "reviewed";
  await remindTask("task", store, () => now);
  state.task.status = "in-progress";
  state.submitted = true;
  await remindTask("task", store, () => now);
  state.submitted = false;
  state.allocation.status = "terminated";
  await remindTask("task", store, () => now);
  state.allocation.status = "active";
  state.active = false;
  await remindTask("task", store, () => now);
  state.active = true;
  let ticks = 0;
  await remindTask("task", store, () => ++ticks === 1 ? now : state.task.deadline);
  assert.equal(reminders.length, 1);
});

test("revised or short deadlines produce a prompt reminder with a deadline-specific key", async () => {
  const { state, store, reminders } = fixture();
  state.task.deadline = new Date(now.getTime() + 60_000);
  await remindTask("task", store, () => now);
  state.task.deadline = new Date(now.getTime() + 120_000);
  await remindTask("task", store, () => now);
  assert.equal(reminders.length, 2);
  assert.notEqual(reminders[0].key, reminders[1].key);
});

test("attendance reminders skip checked-in, inactive and unavailable students", async () => {
  const { state, store, reminders } = fixture();
  await remindAttendance("allocation", store, () => now);
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].key, "attendance:student:2026-12-07T00:00:00.000Z");
  state.checkedIn = true;
  await remindAttendance("allocation", store, () => now);
  state.checkedIn = false;
  state.allocation.status = "completed";
  await remindAttendance("allocation", store, () => now);
  state.allocation.status = "active";
  state.active = false;
  await remindAttendance("allocation", store, () => now);
  assert.equal(reminders.length, 1);
});

test("store failures propagate rather than marking reminders successful", async () => {
  const { store } = fixture();
  store.create = async () => { throw new Error("database unavailable"); };
  await assert.rejects(remindTask("task", store, () => now), /database unavailable/);
  await assert.rejects(remindAttendance("allocation", store, () => now), /database unavailable/);
});

test("Mongo enforces reminder deduplication across concurrent workers and retries", {
  skip: !process.env.LUMORA_REMINDER_TEST_MONGO_URI,
}, async () => {
  await mongoose.connect(process.env.LUMORA_REMINDER_TEST_MONGO_URI!, { autoIndex: false });
  const userId = new Types.ObjectId();
  const reminder: Reminder = {
    key: `test:${userId}`,
    userId: String(userId),
    type: "attendance",
    title: "Reminder",
    body: "Check in",
  };
  let emitted = 0;
  try {
    await ensureReminderIndex();
    await Notification.create([
      { userId, type: "system", title: "Existing", body: "One" },
      { userId, type: "system", title: "Existing", body: "Two" },
    ]);
    await Promise.all(Array.from({ length: 30 }, () => createReminder(reminder, () => { emitted++; })));
    await createReminder(reminder, () => { emitted++; });
    assert.equal(await Notification.countDocuments({ reminderKey: reminder.key }), 1);
    assert.equal(await Notification.countDocuments({ userId }), 3);
    assert.equal(emitted, 1);
  } finally {
    await Notification.deleteMany({ userId });
    await mongoose.disconnect();
  }
});

test("Mongo-backed eligibility uses actual task, user, allocation, submission and attendance fields", {
  skip: !process.env.LUMORA_REMINDER_TEST_MONGO_URI,
}, async () => {
  await mongoose.connect(process.env.LUMORA_REMINDER_TEST_MONGO_URI!, { autoIndex: false });
  const userId = new Types.ObjectId();
  const allocationId = new Types.ObjectId();
  const taskId = new Types.ObjectId();
  const store = makeReminderStore(() => {});
  try {
    await ensureReminderIndex();
    await User.create({ _id: userId, name: "Student", email: `${userId}@example.invalid`, role: "student", roles: ["student"], status: "active" });
    await Allocation.create({ _id: allocationId, applicationId: new Types.ObjectId(), internshipId: new Types.ObjectId(), companyId: new Types.ObjectId(), studentId: userId, status: "active" });
    await Task.create({ _id: taskId, allocationId, mentorId: new Types.ObjectId(), title: "Work", description: "Description", deadline: new Date(now.getTime() + 60_000), status: "assigned" });
    await Promise.all(Array.from({ length: 10 }, () => remindTask(String(taskId), store, () => now)));
    assert.equal(await Notification.countDocuments({ userId, type: "deadline" }), 1);
    await Task.updateOne({ _id: taskId }, { deadline: new Date(now.getTime() + 120_000) });
    await Submission.create({ taskId, studentId: userId });
    await remindTask(String(taskId), store, () => now);
    assert.equal(await Notification.countDocuments({ userId, type: "deadline" }), 1);
    await Attendance.create({ allocationId, studentId: userId, date: attendanceDay(now), checkIn: now });
    await remindAttendance(String(allocationId), store, () => now);
    assert.equal(await Notification.countDocuments({ userId, type: "attendance" }), 0);
    await Attendance.deleteMany({ studentId: userId });
    await User.updateOne({ _id: userId }, { $set: { roles: [] } });
    await remindAttendance(String(allocationId), store, () => now);
    assert.equal(await Notification.countDocuments({ userId, type: "attendance" }), 0);
    await User.updateOne({ _id: userId }, { $set: { roles: ["student"] } });
    await Promise.all(Array.from({ length: 10 }, () => remindAttendance(String(allocationId), store, () => now)));
    assert.equal(await Notification.countDocuments({ userId, type: "attendance" }), 1);
  } finally {
    await Promise.all([
      Notification.deleteMany({ userId }),
      Attendance.deleteMany({ studentId: userId }),
      Submission.deleteMany({ studentId: userId }),
      Task.deleteOne({ _id: taskId }),
      Allocation.deleteOne({ _id: allocationId }),
      User.deleteOne({ _id: userId }),
    ]);
    await mongoose.disconnect();
  }
});

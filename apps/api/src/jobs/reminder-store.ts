import { Allocation } from "../modules/allocations/model.js";
import { Attendance } from "../modules/attendance/model.js";
import { Submission } from "../modules/submissions/model.js";
import { Task } from "../modules/tasks/model.js";
import { User } from "../modules/users/model.js";
import { approvedRolesFor } from "../modules/users/roles.js";
import type { ReminderStore } from "./reminder-logic.js";
import { createReminder } from "./reminder-persistence.js";

export function makeReminderStore(emit: (userId: string, event: string, payload: unknown) => void): ReminderStore {
  return {
    async task(id) {
      const task = await Task.findById(id).select("allocationId title status deadline").lean();
      return task && {
        id: String(task._id),
        allocationId: String(task.allocationId),
        title: task.title,
        status: task.status,
        deadline: task.deadline,
      };
    },
    async allocation(id) {
      const allocation = await Allocation.findById(id).select("studentId status").lean();
      return allocation && {
        id: String(allocation._id),
        studentId: String(allocation.studentId),
        status: allocation.status,
      };
    },
    async activeStudent(id) {
      const user = await User.findById(id).select("status role roles").lean();
      return Boolean(user && user.status === "active" && approvedRolesFor(user).includes("student"));
    },
    async submitted(taskId, studentId) {
      return Boolean(await Submission.exists({ taskId, studentId }));
    },
    async checkedIn(studentId, utcDay) {
      return Boolean(await Attendance.exists({ studentId, date: utcDay, checkIn: { $type: "date" } }));
    },
    async create(reminder) {
      await createReminder(reminder, emit);
    },
  };
}

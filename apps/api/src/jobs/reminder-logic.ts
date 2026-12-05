export interface ReminderTask {
  id: string;
  allocationId: string;
  title: string;
  status: string;
  deadline: Date;
}

export interface ReminderAllocation {
  id: string;
  studentId: string;
  status: string;
}

export interface Reminder {
  key: string;
  userId: string;
  type: "deadline" | "attendance";
  title: string;
  body: string;
  entityRef?: { kind: string; id: string };
}

export interface ReminderStore {
  task(id: string): Promise<ReminderTask | null>;
  allocation(id: string): Promise<ReminderAllocation | null>;
  activeStudent(id: string): Promise<boolean>;
  submitted(taskId: string, studentId: string): Promise<boolean>;
  checkedIn(studentId: string, utcDay: Date): Promise<boolean>;
  create(reminder: Reminder): Promise<void>;
}

const kolkataClock = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Kolkata",
  weekday: "short",
  hour: "2-digit",
  hourCycle: "h23",
});

export function attendanceWindow(now: Date): boolean {
  const parts = kolkataClock.formatToParts(now);
  const weekday = parts.find((part) => part.type === "weekday")?.value;
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  return ["Mon", "Tue", "Wed", "Thu", "Fri"].includes(weekday ?? "") && hour >= 9;
}

export function attendanceDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function taskDueForReminder(deadline: Date, now: Date): boolean {
  const remaining = deadline.getTime() - now.getTime();
  return remaining > 0 && remaining <= 24 * 60 * 60 * 1000;
}

export async function remindTask(id: string, store: ReminderStore, clock = () => new Date()): Promise<void> {
  const task = await store.task(id);
  if (!task || !["assigned", "in-progress"].includes(task.status) || !taskDueForReminder(task.deadline, clock())) return;
  const allocation = await store.allocation(task.allocationId);
  if (!allocation || allocation.status !== "active") return;
  if (!await store.activeStudent(allocation.studentId)) return;
  if (await store.submitted(task.id, allocation.studentId)) return;
  if (!taskDueForReminder(task.deadline, clock())) return;
  await store.create({
    key: `task:${task.id}:${allocation.studentId}:${task.deadline.toISOString()}`,
    userId: allocation.studentId,
    type: "deadline",
    title: "Task deadline approaching",
    body: `Your task "${task.title}" is due within 24 hours.`,
    entityRef: { kind: "task", id: task.id },
  });
}

export async function remindAttendance(id: string, store: ReminderStore, clock = () => new Date()): Promise<void> {
  const now = clock();
  if (!attendanceWindow(now)) return;
  const day = attendanceDay(now);
  const allocation = await store.allocation(id);
  if (!allocation || allocation.status !== "active") return;
  if (!await store.activeStudent(allocation.studentId)) return;
  if (await store.checkedIn(allocation.studentId, day)) return;
  const current = clock();
  if (!attendanceWindow(current) || attendanceDay(current).getTime() !== day.getTime()) return;
  await store.create({
    key: `attendance:${allocation.studentId}:${day.toISOString()}`,
    userId: allocation.studentId,
    type: "attendance",
    title: "Attendance reminder",
    body: "Remember to check in for your attendance today.",
  });
}

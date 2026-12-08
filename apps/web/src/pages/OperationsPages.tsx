import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Briefcase, Calendar, CalendarCheck, CheckCircle2, FileText, ListChecks, LogIn, LogOut, Percent } from "lucide-react";
import { apiRequest } from "../lib/api";
import { useAppSelector } from "../app/hooks";

interface Allocation {
  _id: string;
  status: string;
  studentId?: { _id: string; name: string };
  mentorId?: { _id: string; name: string };
  internshipId?: { title: string };
}

interface Task {
  _id: string;
  title: string;
  description: string;
  deadline: string;
  priority: string;
  status: string;
}

interface TaskSubmission {
  _id: string;
  taskId: { _id: string };
  submittedAt: string;
  status: string;
  feedback?: { rating: number; comments: string };
  attachment?: { originalName: string };
}

interface AttendanceRecord {
  _id: string;
  date: string;
  checkIn?: string;
  checkOut?: string;
  hoursWorked: number;
  status: "present" | "absent" | "leave" | "half-day";
}

interface MentorSubmission {
  _id: string;
  taskId: { title: string };
  studentId: { name: string };
  repoUrl?: string;
  liveUrl?: string;
  notes?: string;
  submittedAt: string;
  status: string;
  feedback?: { rating: number; comments: string };
  attachment?: { originalName: string };
}

function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const tone = normalized.includes("complete") || normalized.includes("approved") || normalized.includes("reviewed")
    ? " success"
    : normalized.includes("pending") || normalized.includes("progress") || normalized.includes("assigned")
      ? " warning"
      : "";
  return <span className={`status-badge${tone}`}>{status}</span>;
}

function SubmissionAttachment({ id, name }: { id: string; name: string }) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function download() {
    setError("");
    setLoading(true);
    const downloadWindow = window.open("about:blank", "_blank");
    if (downloadWindow) downloadWindow.opener = null;
    try {
      const result = await apiRequest<{ url: string }>(`/submissions/${id}/attachment/download`);
      if (downloadWindow) downloadWindow.location.href = result.url;
      else window.location.assign(result.url);
    } catch (reason) {
      downloadWindow?.close();
      setError(reason instanceof Error ? reason.message : "Could not download attachment.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <button type="button" className="button button-secondary" disabled={loading} onClick={() => void download()}>
        Download {name}
      </button>
      {error && <p className="error-message" role="alert">{error}</p>}
    </div>
  );
}

export function StudentTasksPage() {
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState<Record<string, boolean>>({});
  const tasks = useQuery({
    queryKey: ["tasks"],
    queryFn: () => apiRequest<Task[]>("/tasks/me"),
  });
  const submissions = useQuery({
    queryKey: ["student-submissions"],
    queryFn: () => apiRequest<TaskSubmission[]>("/submissions/me"),
  });

  async function submitTask(event: FormEvent<HTMLFormElement>, taskId: string) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    for (const key of ["repoUrl", "liveUrl", "notes"]) {
      if (!form.get(key)) form.delete(key);
    }
    const file = form.get("file");
    if (file instanceof File && !file.name) form.delete("file");
    setErrors((previous) => ({ ...previous, [taskId]: "" }));
    setSubmitting((previous) => ({ ...previous, [taskId]: true }));
    try {
      await apiRequest(`/submissions/task/${taskId}`, {
        method: "POST",
        body: form,
      });
      formElement.reset();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["tasks"] }),
        queryClient.invalidateQueries({ queryKey: ["student-submissions"] }),
      ]);
    } catch (reason) {
      setErrors((previous) => ({
        ...previous,
        [taskId]: reason instanceof Error ? reason.message : "Could not submit task.",
      }));
    } finally {
      setSubmitting((previous) => ({ ...previous, [taskId]: false }));
    }
  }

  return (
    <section className="page-section">
      <p className="eyebrow">LEARNING PLAN</p>
      <h1>Tasks</h1>
      {tasks.isLoading && <p>Loading tasks…</p>}
      {tasks.isError && <p className="error-message">Could not load tasks.</p>}
      <div className="card-list">
        {tasks.data?.map((task) => (
          <article className="surface-card task-card" key={task._id}>
            <div className="task-card-header">
              <div>
                <p className="eyebrow">{task.priority} priority</p>
                <h2>{task.title}</h2>
              </div>
              <StatusBadge status={task.status} />
            </div>
            <p className="task-description">{task.description}</p>
            <p className="task-due">Due {new Date(task.deadline).toLocaleString()}</p>
            {submissions.data?.filter((submission) => submission.taskId?._id === task._id).map((submission) => (
              <div key={submission._id}>
                <p className={submission.feedback ? "success-message" : "muted"}>
                  {submission.feedback
                    ? `Mentor feedback · ${submission.feedback.rating}/10 · ${submission.feedback.comments}`
                    : `Submitted ${new Date(submission.submittedAt).toLocaleString()} · Awaiting review`}
                </p>
                {submission.attachment?.originalName && (
                  <SubmissionAttachment id={submission._id} name={submission.attachment.originalName} />
                )}
              </div>
            ))}
            {task.status !== "reviewed" && (
              <form className="form task-submit" onSubmit={(event) => void submitTask(event, task._id)}>
                <label>Repository URL<input name="repoUrl" type="url" /></label>
                <label>Live project URL<input name="liveUrl" type="url" /></label>
                <label>Notes<textarea name="notes" maxLength={3000} rows={2} /></label>
                <label>Document (optional; PDF or DOCX, maximum 10 MB)
                  <input name="file" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" />
                </label>
                {errors[task._id] && <p className="error-message" role="alert">{errors[task._id]}</p>}
                <button className="button button-secondary" disabled={submitting[task._id]}>Submit work</button>
              </form>
            )}
          </article>
        ))}
        {tasks.data?.length === 0 && <p className="empty-state">Your mentor has not assigned any tasks.</p>}
      </div>
    </section>
  );
}

export function MentorTasksPage() {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const allocations = useQuery({
    queryKey: ["mentor-allocations"],
    queryFn: () => apiRequest<Allocation[]>("/allocations/mentor/me"),
  });
  const tasks = useQuery({
    queryKey: ["tasks"],
    queryFn: () => apiRequest<Task[]>("/tasks/me"),
  });

  function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setError("");
    const payload = {
      allocationId: form.get("allocationId"),
      title: form.get("title"),
      description: form.get("description"),
      priority: form.get("priority"),
      deadline: form.get("deadline"),
    };
    void apiRequest<Task>("/tasks", {
      method: "POST",
      body: JSON.stringify(payload),
    }).then(async () => {
      formElement.reset();
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
    }).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : "Could not assign task.");
    });
  }

  function updateTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingTask) return;
    const form = new FormData(event.currentTarget);
    setError("");
    void apiRequest<Task>(`/tasks/${editingTask._id}`, {
      method: "PATCH",
      body: JSON.stringify({
        title: String(form.get("title")),
        description: String(form.get("description")),
        priority: String(form.get("priority")),
        deadline: String(form.get("deadline")),
      }),
    }).then(async () => {
      setEditingTask(null);
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
    }).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : "Could not update task.");
    });
  }

  return (
    <section className="page-section">
      <p className="eyebrow">MENTOR WORKSPACE</p>
      <h1>Manage tasks</h1>
      <div className="two-column">
        <form className="surface-card form" onSubmit={createTask}>
          <h2>Assign a task</h2>
          <label>Intern
            <select name="allocationId" required defaultValue="">
              <option value="" disabled>Select an intern</option>
              {allocations.data?.map((allocation) => (
                <option key={allocation._id} value={allocation._id}>
                  {allocation.studentId?.name ?? "Intern"} — {allocation.internshipId?.title ?? "Internship"}
                </option>
              ))}
            </select>
          </label>
          <label>Task title<input name="title" minLength={3} maxLength={200} required /></label>
          <label>Description<textarea name="description" minLength={10} maxLength={5000} rows={4} required /></label>
          <label>Priority
            <select name="priority" defaultValue="medium">
              <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option>
            </select>
          </label>
          <label>Deadline<input name="deadline" type="datetime-local" required /></label>
          {error && <p className="error-message" role="alert">{error}</p>}
          <button className="button button-primary">Assign task</button>
        </form>
        {editingTask && (
          <form className="surface-card form" onSubmit={updateTask}>
            <h2>Edit task</h2>
            <label>Task title<input name="title" defaultValue={editingTask.title} minLength={3} maxLength={200} required /></label>
            <label>Description<textarea name="description" defaultValue={editingTask.description} minLength={10} maxLength={5000} rows={4} required /></label>
            <label>Priority
              <select name="priority" defaultValue={editingTask.priority}>
                <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option>
              </select>
            </label>
            <label>Deadline<input name="deadline" type="datetime-local" defaultValue={editingTask.deadline.slice(0, 16)} required /></label>
            {error && <p className="error-message" role="alert">{error}</p>}
            <div className="button-row">
              <button className="button button-primary">Save changes</button>
              <button type="button" className="button button-secondary" onClick={() => setEditingTask(null)}>Cancel</button>
            </div>
          </form>
        )}
        <div className="card-list">
          {tasks.data?.map((task) => (
            <article className="surface-card task-card" key={task._id}>
              <div className="task-card-header">
                <div>
                  <p className="eyebrow">{task.priority} priority</p>
                  <h2>{task.title}</h2>
                </div>
                <StatusBadge status={task.status} />
              </div>
              <p className="task-description">{task.description}</p>
              <p className="task-due">Due {new Date(task.deadline).toLocaleString()}</p>
              <button className="button button-secondary" type="button" onClick={() => { setEditingTask(task); setError(""); }}>Edit task</button>
            </article>
          ))}
          {tasks.isError && <p className="error-message">Could not load tasks.</p>}
        </div>
      </div>
    </section>
  );
}

export function MentorSubmissionsPage() {
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submissions = useQuery({
    queryKey: ["mentor-submissions"],
    queryFn: () => apiRequest<MentorSubmission[]>("/submissions/mentor/me"),
  });

  async function review(event: FormEvent<HTMLFormElement>, submissionId: string) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setErrors((previous) => ({ ...previous, [submissionId]: "" }));
    try {
      await apiRequest(`/submissions/${submissionId}/feedback`, {
        method: "PATCH",
        body: JSON.stringify({
          comments: form.get("comments"),
          rating: Number(form.get("rating")),
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ["mentor-submissions"] });
      formElement.reset();
    } catch (reason) {
      setErrors((previous) => ({
        ...previous,
        [submissionId]: reason instanceof Error ? reason.message : "Could not save feedback.",
      }));
    }
  }

  return (
    <section className="page-section">
      <p className="eyebrow">MENTOR WORKSPACE</p>
      <h1>Review submissions</h1>
      {submissions.isLoading && <p>Loading submissions…</p>}
      {submissions.isError && <p className="error-message">Could not load submissions.</p>}
      <div className="card-list">
        {submissions.data?.map((submission) => (
          <article className="surface-card" key={submission._id}>
            <p className="eyebrow">{submission.studentId?.name} · {submission.status}</p>
            <h2>{submission.taskId?.title ?? "Task submission"}</h2>
            <p className="muted">Submitted {new Date(submission.submittedAt).toLocaleString()}</p>
            {submission.repoUrl && <p><a href={submission.repoUrl} target="_blank" rel="noreferrer">Repository</a></p>}
            {submission.liveUrl && <p><a href={submission.liveUrl} target="_blank" rel="noreferrer">Live project</a></p>}
            {submission.notes && <p>{submission.notes}</p>}
            {submission.attachment?.originalName && (
              <SubmissionAttachment id={submission._id} name={submission.attachment.originalName} />
            )}
            {submission.feedback && (
              <p className="success-message">Reviewed · {submission.feedback.rating}/10 · {submission.feedback.comments}</p>
            )}
            {submission.status !== "reviewed" && (
              <form className="form" onSubmit={(event) => void review(event, submission._id)}>
                <label>Rating (0–10)<input name="rating" type="number" min="0" max="10" step="0.5" required /></label>
                <label>Feedback<textarea name="comments" minLength={1} maxLength={3000} rows={3} required /></label>
                {errors[submission._id] && <p className="error-message" role="alert">{errors[submission._id]}</p>}
                <button className="button button-primary">Submit review</button>
              </form>
            )}
          </article>
        ))}
        {submissions.data?.length === 0 && <p className="empty-state">There are no submissions awaiting review.</p>}
      </div>
    </section>
  );
}

const attendanceStatusLabels: Record<AttendanceRecord["status"], string> = {
  present: "Present",
  absent: "Absent",
  leave: "Leave",
  "half-day": "Half day",
};

function formatTime(value?: string) {
  return value ? new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—";
}

function formatHours(hours: number) {
  const totalMinutes = Math.round(hours * 60);
  return `${Math.floor(totalMinutes / 60)}h ${String(totalMinutes % 60).padStart(2, "0")}m`;
}

export function StudentAttendancePage() {
  const { user } = useAppSelector((state) => state.auth);
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState("");
  const [mentorStatus, setMentorStatus] = useState<"present" | "absent" | "leave" | "half-day">("present");
  const [mentorDate, setMentorDate] = useState(new Date().toISOString().slice(0, 10));
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const allocations = useQuery({
    queryKey: ["role-allocations", user?.role],
    queryFn: () => apiRequest<Allocation[]>(
      user?.role === "mentor" ? "/allocations/mentor/me" : "/allocations/me",
    ),
  });
  const active = allocations.data?.filter((allocation) => allocation.status === "active") ?? [];
  const attendance = useQuery({
    queryKey: ["attendance", selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => apiRequest<AttendanceRecord[]>(`/attendance/allocation/${selectedId}`),
  });

  async function punch(action: "check-in" | "check-out") {
    if (!selectedId) return;
    setError("");
    setPending(true);
    try {
      await apiRequest(`/attendance/${action}`, {
        method: "POST",
        body: JSON.stringify({ allocationId: selectedId }),
      });
      await queryClient.invalidateQueries({ queryKey: ["attendance", selectedId] });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Attendance could not be recorded.");
    } finally {
      setPending(false);
    }
  }

  async function markMentorAttendance() {
    if (!selectedId) return;
    setError("");
    try {
      await apiRequest(`/attendance/mentor/${selectedId}/mark`, {
        method: "POST",
        body: JSON.stringify({ status: mentorStatus, date: mentorDate }),
      });
      await queryClient.invalidateQueries({ queryKey: ["attendance", selectedId] });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Attendance could not be marked.");
    }
  }

  const records = [...(attendance.data ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  const todayKey = new Date().toISOString().slice(0, 10);
  const today = records.find((record) => record.date.slice(0, 10) === todayKey);
  const presentDays = records.filter((record) => record.status === "present" || record.status === "half-day").length;
  const workedRecords = records.filter((record) => record.checkIn && record.checkOut);
  const averageHours = workedRecords.length
    ? workedRecords.reduce((sum, record) => sum + record.hoursWorked, 0) / workedRecords.length
    : null;
  const isStudent = user?.role === "student";
  const checkedIn = Boolean(today?.checkIn);
  const checkedOut = Boolean(today?.checkOut);
  const todayStatus = checkedOut ? "Completed" : checkedIn ? "Checked in" : "Not checked in";
  const todayHours = checkedOut && today ? formatHours(today.hoursWorked) : checkedIn ? "In progress" : "—";
  const selectedTitle = active.find((allocation) => allocation._id === selectedId)?.internshipId?.title;

  return (
    <section className="page-section">
      <div className="page-heading">
        <div>
          <h1>Attendance</h1>
          <p className="muted">Manage your daily internship attendance.</p>
        </div>
        <div className="page-date">
          <Calendar size={16} aria-hidden="true" />
          {new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        </div>
      </div>

      <div className="summary-strip">
        <div className="summary-item"><span>Today's status</span><strong>{selectedId ? todayStatus : "—"}</strong></div>
        <div className="summary-item"><span>Hours worked today</span><strong>{selectedId ? todayHours : "—"}</strong></div>
        <div className="summary-item"><span>Attendance days</span><strong>{selectedId ? presentDays : "—"}</strong></div>
        {averageHours !== null && (
          <div className="summary-item"><span>Average working hours</span><strong>{formatHours(averageHours)}</strong></div>
        )}
      </div>

      <div className="panel">
        <div className="panel-header">
          <h2>{isStudent ? "Check in / check out" : "Mark attendance"}</h2>
        </div>
        <div className="panel-body">
          <label className="select-field panel-select">Active internship
            <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
              <option value="">Select an internship</option>
              {active.map((allocation) => (
                <option value={allocation._id} key={allocation._id}>{allocation.internshipId?.title ?? "Internship"}</option>
              ))}
            </select>
          </label>
          {!allocations.isLoading && !active.length && <p className="empty-state">No active internship allocations.</p>}
          {selectedId && isStudent && (
            <>
              <dl className="detail-grid">
                <div><dt>Internship</dt><dd>{selectedTitle ?? "Internship"}</dd></div>
                <div><dt>Check-in</dt><dd>{formatTime(today?.checkIn)}</dd></div>
                <div><dt>Check-out</dt><dd>{formatTime(today?.checkOut)}</dd></div>
                <div><dt>Working duration</dt><dd>{checkedOut && today ? formatHours(today.hoursWorked) : "—"}</dd></div>
                <div><dt>Status</dt><dd>{todayStatus}</dd></div>
              </dl>
              <div className="button-row">
                <button className="button button-primary" disabled={pending || checkedIn} onClick={() => void punch("check-in")}>
                  <LogIn aria-hidden="true" />Check in
                </button>
                <button className="button button-secondary" disabled={pending || !checkedIn || checkedOut} onClick={() => void punch("check-out")}>
                  <LogOut aria-hidden="true" />Check out
                </button>
                {checkedOut && <span className="muted">Attendance completed for today.</span>}
              </div>
            </>
          )}
          {selectedId && user?.role === "mentor" && (
            <form className="inline-form" onSubmit={(event) => { event.preventDefault(); void markMentorAttendance(); }}>
              <label>Date<input type="date" value={mentorDate} onChange={(event) => setMentorDate(event.target.value)} required /></label>
              <label>Status
                <select value={mentorStatus} onChange={(event) => setMentorStatus(event.target.value as typeof mentorStatus)}>
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                  <option value="leave">Leave</option>
                  <option value="half-day">Half-day</option>
                </select>
              </label>
              <button className="button button-primary">Mark attendance</button>
            </form>
          )}
          {error && <p className="error-message" role="alert">{error}</p>}
        </div>
      </div>

      {selectedId && (
        <div className="panel">
          <div className="panel-header"><h2>Attendance history</h2></div>
          {attendance.isLoading && <p className="panel-body muted">Loading attendance…</p>}
          {attendance.isError && <p className="panel-body error-message">Could not load attendance history.</p>}
          {attendance.data && !records.length && <p className="panel-body muted">No attendance records yet.</p>}
          {records.length > 0 && (
            <div className="table-scroll table-flush">
              <table>
                <thead>
                  <tr><th>Date</th><th>Check-in</th><th>Check-out</th><th>Working hours</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {records.map((record) => (
                    <tr key={record._id}>
                      <td>{new Date(record.date).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</td>
                      <td>{formatTime(record.checkIn)}</td>
                      <td>{formatTime(record.checkOut)}</td>
                      <td>{record.checkOut ? formatHours(record.hoursWorked) : "—"}</td>
                      <td><span className={`status-text status-${record.status}`}>{attendanceStatusLabels[record.status]}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function StudentEvaluationsPage() {
  const evaluations = useQuery({
    queryKey: ["student-evaluations"],
    queryFn: () => apiRequest<Array<{ _id: string; overallScore: number; remarks?: string; period: string }>>("/evaluations/me"),
  });
  return (
    <section className="page-section">
      <p className="eyebrow">PERFORMANCE</p>
      <h1>Evaluations</h1>
      {evaluations.isLoading && <p>Loading evaluations…</p>}
      {evaluations.isError && <p className="error-message">Could not load evaluations.</p>}
      <div className="evaluation-grid">
        {evaluations.data?.map((evaluation) => (
          <article className="surface-card evaluation-card" key={evaluation._id}>
            <div className="evaluation-card-header">
              <div>
                <p className="eyebrow">Evaluation</p>
                <h2>{evaluation.period}</h2>
              </div>
              <div className="evaluation-score" aria-label={`Overall score ${evaluation.overallScore} out of 10`}>
                <strong>{evaluation.overallScore}</strong>
                <span>/10</span>
              </div>
            </div>
            <div className="evaluation-divider" />
            <p className="evaluation-remarks">{evaluation.remarks || "No additional remarks."}</p>
          </article>
        ))}
        {evaluations.data?.length === 0 && <p className="empty-state">No evaluations have been published.</p>}
      </div>
    </section>
  );
}

export function MentorEvaluationsPage() {
  const queryClient = useQueryClient();
  const [allocationId, setAllocationId] = useState("");
  const [error, setError] = useState("");
  const allocations = useQuery({
    queryKey: ["mentor-allocations"],
    queryFn: () => apiRequest<Allocation[]>("/allocations/mentor/me"),
  });
  const evaluations = useQuery({
    queryKey: ["allocation-evaluations", allocationId],
    enabled: Boolean(allocationId),
    queryFn: () => apiRequest<EvaluationSummary[]>(`/evaluations/allocation/${allocationId}`),
  });

  async function submitEvaluation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setError("");
    const payload = {
      allocationId,
      period: form.get("period"),
      remarks: String(form.get("remarks") ?? "") || undefined,
      scores: {
        taskCompletion: Number(form.get("taskCompletion")),
        attendance: Number(form.get("attendance")),
        technicalSkill: Number(form.get("technicalSkill")),
        communication: Number(form.get("communication")),
        feedback: Number(form.get("feedback")),
      },
    };
    try {
      await apiRequest("/evaluations", { method: "POST", body: JSON.stringify(payload) });
      await queryClient.invalidateQueries({ queryKey: ["allocation-evaluations", allocationId] });
      formElement.reset();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not publish evaluation.");
    }
  }

  return (
    <section className="page-section">
      <p className="eyebrow">MENTOR WORKSPACE</p>
      <h1>Evaluations</h1>
      <label className="select-field">Internship
        <select value={allocationId} onChange={(event) => setAllocationId(event.target.value)}>
          <option value="">Select an intern</option>
          {allocations.data?.filter((item) => item.status === "active").map((allocation) => (
            <option value={allocation._id} key={allocation._id}>
              {allocation.studentId?.name ?? "Intern"} — {allocation.internshipId?.title ?? "Internship"}
            </option>
          ))}
        </select>
      </label>
      {allocations.isError && <p className="error-message">Could not load assigned interns.</p>}
      {allocationId && (
        <div className="two-column">
          <form className="surface-card form" onSubmit={(event) => void submitEvaluation(event)}>
            <h2>Publish an evaluation</h2>
            <label>Period
              <select name="period" defaultValue="monthly">
                <option value="monthly">Monthly</option><option value="midterm">Midterm</option><option value="final">Final</option>
              </select>
            </label>
            <div className="evaluation-score-grid">
              {scoreFields.map(([name, label]) => (
                <label key={name}>{label} (0–10)
                  <input name={name} type="number" min="0" max="10" step="0.5" defaultValue="8" required />
                </label>
              ))}
            </div>
            <label>Remarks<textarea name="remarks" maxLength={2000} rows={4} /></label>
            {error && <p className="error-message" role="alert">{error}</p>}
            <button className="button button-primary">Publish evaluation</button>
          </form>
          <div className="card-list">
            {evaluations.isLoading && <p>Loading evaluation history…</p>}
            {evaluations.isError && <p className="error-message">Could not load evaluation history.</p>}
            {evaluations.data?.map((evaluation) => (
              <article className="surface-card evaluation-card" key={evaluation._id}>
                <div className="evaluation-card-header">
                  <div>
                    <p className="eyebrow">{evaluation.period}</p>
                    <h2>Evaluation</h2>
                  </div>
                  <div className="evaluation-score" aria-label={`Overall score ${evaluation.overallScore} out of 10`}>
                    <strong>{evaluation.overallScore}</strong>
                    <span>/10</span>
                  </div>
                </div>
                <div className="evaluation-divider" />
                <p className="muted">{new Date(evaluation.createdAt).toLocaleDateString()}</p>
                <p className="evaluation-remarks">{evaluation.remarks || "No additional remarks."}</p>
              </article>
            ))}
            {evaluations.data?.length === 0 && <p className="empty-state">No evaluations have been published for this intern.</p>}
          </div>
        </div>
      )}
    </section>
  );
}

const scoreFields = [
  ["taskCompletion", "Task completion"],
  ["attendance", "Attendance"],
  ["technicalSkill", "Technical skills"],
  ["communication", "Communication"],
  ["feedback", "Feedback"],
] as const;

interface EvaluationSummary {
  _id: string;
  period: string;
  overallScore: number;
  remarks?: string;
  createdAt: string;
}

function GenericAnalyticsPage() {
  const analytics = useQuery({
    queryKey: ["role-analytics"],
    queryFn: async () => {
      const currentPath = window.location.pathname;
      const path = currentPath.startsWith("/admin")
        ? "/analytics/admin"
        : currentPath.startsWith("/student")
          ? "/analytics/student"
          : currentPath.startsWith("/mentor")
            ? "/analytics/mentor"
            : "/analytics/company";
      return apiRequest<Record<string, number | unknown[]>>(path);
    },
  });
  return (
    <section className="page-section">
      <p className="eyebrow">INSIGHTS</p>
      <h1>Analytics</h1>
      {analytics.isLoading && <p>Loading analytics…</p>}
      {analytics.isError && <p className="error-message">Could not load analytics.</p>}
      {analytics.data && <div className="metric-grid">
        {Object.entries(analytics.data).map(([label, value]) => (
          <article className="surface-card metric" key={label}>
            <span className="muted">{label.replace(/[A-Z]/g, (letter) => ` ${letter}`).trim()}</span>
            <strong>{typeof value === "number" ? value : Array.isArray(value) ? value.length : "—"}</strong>
          </article>
        ))}
      </div>}
    </section>
  );
}interface StudentAnalytics {
  applications: number;
  activeInternships: number;
  tasksTotal: number;
  tasksCompleted: number;
  attendanceDays: number;
  completionRate: number;
}

interface StudentApplication {
  _id: string;
  status: string;
  createdAt?: string;
  internshipId?: { title?: string } | null;
}

interface StudentTask {
  _id: string;
  title: string;
  deadline: string;
  status: string;
}

function BarList({ rows }: { rows: Array<{ label: string; value: number }> }) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return (
    <div className="bar-list">
      {rows.map((row) => (
        <div className="bar-row" key={row.label}>
          <span className="bar-label">{row.label}</span>
          <div className="progress-track"><div className="progress-value" style={{ width: `${(row.value / max) * 100}%` }} /></div>
          <strong>{row.value}</strong>
        </div>
      ))}
    </div>
  );
}

function StudentProgressPage() {
  const analytics = useQuery({ queryKey: ["role-analytics", "student"], queryFn: () => apiRequest<StudentAnalytics>("/analytics/student") });
  const allocations = useQuery({ queryKey: ["role-allocations", "student"], queryFn: () => apiRequest<Allocation[]>("/allocations/me") });
  const tasks = useQuery({ queryKey: ["student-tasks"], queryFn: () => apiRequest<StudentTask[]>("/tasks/me") });
  const applications = useQuery({ queryKey: ["student-applications"], queryFn: () => apiRequest<StudentApplication[]>("/applications/me") });

  const data = analytics.data;
  const stats = data ? [
    { label: "Applications", value: data.applications, icon: FileText },
    { label: "Active internships", value: data.activeInternships, icon: Briefcase },
    { label: "Total tasks", value: data.tasksTotal, icon: ListChecks },
    { label: "Completed tasks", value: data.tasksCompleted, icon: CheckCircle2 },
    { label: "Attendance days", value: data.attendanceDays, icon: CalendarCheck },
    { label: "Completion rate", value: `${data.completionRate}%`, icon: Percent },
  ] : [];

  const activeInternships = allocations.data?.filter((allocation) => allocation.status === "active") ?? [];
  const taskList = tasks.data ?? [];
  const pendingTasks = taskList.filter((task) => task.status !== "reviewed");
  const taskCounts = [
    { label: "Assigned", value: taskList.filter((task) => task.status === "assigned").length },
    { label: "In progress", value: taskList.filter((task) => task.status === "in-progress").length },
    { label: "Submitted", value: taskList.filter((task) => task.status === "submitted").length },
    { label: "Reviewed", value: taskList.filter((task) => task.status === "reviewed").length },
  ];
  const applicationCounts = Object.entries(
    (applications.data ?? []).reduce<Record<string, number>>((acc, application) => {
      acc[application.status] = (acc[application.status] ?? 0) + 1;
      return acc;
    }, {}),
  ).map(([label, value]) => ({ label: label.replace(/([a-z])([A-Z])/g, "$1 $2"), value }));
  const recentApplications = (applications.data ?? []).slice(0, 5);

  return (
    <section className="page-section">
      <div className="page-heading">
        <div>
          <h1>My Progress</h1>
          <p className="muted">Overview of your internship activities and performance.</p>
        </div>
      </div>
      {analytics.isLoading && <p className="muted">Loading progress…</p>}
      {analytics.isError && <p className="error-message">Could not load progress.</p>}
      {data && (
        <div className="stat-strip">
          {stats.map(({ label, value, icon: StatIcon }) => (
            <div className="stat-item" key={label}>
              <span className="stat-label"><StatIcon size={14} aria-hidden="true" />{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      )}

      {data && (
        <div className="panel-grid">
          <div className="panel">
            <div className="panel-header"><h2>Task completion</h2><span className="muted">{data.tasksCompleted} of {data.tasksTotal} reviewed</span></div>
            <div className="panel-body">
              <div className="progress-track"><div className="progress-value" style={{ width: `${data.completionRate}%` }} /></div>
              {taskList.length > 0 ? <BarList rows={taskCounts} /> : <p className="muted">No tasks assigned yet.</p>}
            </div>
          </div>
          <div className="panel">
            <div className="panel-header"><h2>Application status</h2><span className="muted">{data.applications} total</span></div>
            <div className="panel-body">
              {applicationCounts.length > 0 ? <BarList rows={applicationCounts} /> : <p className="muted">You haven't applied to any internships yet.</p>}
            </div>
          </div>
        </div>
      )}

      {data && (
        <div className="panel-grid">
          <div className="panel">
            <div className="panel-header"><h2>Internship progress</h2></div>
            <div className="panel-body">
              {activeInternships.length > 0 ? (
                <div className="data-list">
                  {activeInternships.map((allocation) => (
                    <div className="data-row" key={allocation._id}>
                      <div className="data-row-main">
                        <strong>{allocation.internshipId?.title ?? "Internship"}</strong>
                        <span>{allocation.mentorId?.name ? `Mentor: ${allocation.mentorId.name}` : "Active"}</span>
                      </div>
                      <span className="status-text status-present">Active</span>
                    </div>
                  ))}
                </div>
              ) : <p className="muted">No active internships.</p>}
              <h3 className="panel-subtitle">Pending tasks ({pendingTasks.length})</h3>
              {pendingTasks.length > 0 ? (
                <div className="data-list">
                  {pendingTasks.slice(0, 5).map((task) => (
                    <div className="data-row" key={task._id}>
                      <div className="data-row-main">
                        <strong>{task.title}</strong>
                        <span>Due {new Date(task.deadline).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}</span>
                      </div>
                      <span className="status-text">{task.status.replace("-", " ")}</span>
                    </div>
                  ))}
                </div>
              ) : <p className="muted">No pending tasks.</p>}
            </div>
          </div>
          <div className="panel">
            <div className="panel-header"><h2>Recent activity</h2></div>
            <div className="panel-body">
              {recentApplications.length > 0 ? (
                <div className="data-list">
                  {recentApplications.map((application) => (
                    <div className="data-row" key={application._id}>
                      <div className="data-row-main">
                        <strong>{application.internshipId?.title ?? "Internship application"}</strong>
                        <span>{application.createdAt ? `Applied ${new Date(application.createdAt).toLocaleDateString()}` : "Application"}</span>
                      </div>
                      <span className="status-text">{application.status.replace(/([a-z])([A-Z])/g, "$1 $2")}</span>
                    </div>
                  ))}
                </div>
              ) : <p className="muted">No recent activity.</p>}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export function AnalyticsPage() {
  const role = useAppSelector((state) => state.auth.user?.role);
  if (role === "student") return <StudentProgressPage />;
  return <GenericAnalyticsPage />;
}



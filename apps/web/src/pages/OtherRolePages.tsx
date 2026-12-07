import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { publicRoles, type AdminRoleRequest, type PublicRole, type Role, type RoleAuditInfo, type RoleRequestInfo } from "@lumora/shared-types";
import { apiRequest } from "../lib/api";
import { useAppSelector } from "../app/hooks";
import { Icon, type IconName } from "../components/Icon";
import { Link } from "react-router-dom";

export function MentorDashboard() {
  const { user } = useAppSelector((state) => state.auth);
  const queryClient = useQueryClient();
  const [profileError, setProfileError] = useState("");
  const [profileMessage, setProfileMessage] = useState("");
  const profile = useQuery({
    queryKey: ["mentor-profile"],
    queryFn: () => apiRequest<Record<string, unknown>>("/mentors/me"),
  });
  const analytics = useQuery({
    queryKey: ["mentor-analytics"],
    queryFn: () => apiRequest<{
      activeInterns: number;
      tasks: number;
      pendingReviews: number;
      evaluations: number;
    }>("/analytics/mentor"),
  });
  const saveProfile = useMutation({
    mutationFn: (body: { designation: string; expertise: string[] }) =>
      apiRequest<Record<string, unknown>>("/mentors/me", {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    onSuccess: async () => {
      setProfileError("");
      setProfileMessage("Mentor profile saved.");
      await queryClient.invalidateQueries({ queryKey: ["mentor-profile"] });
    },
    onError: (reason) => setProfileError(reason instanceof Error ? reason.message : "Could not save mentor profile."),
  });

  function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    saveProfile.mutate({
      designation: String(form.get("designation") ?? ""),
      expertise: String(form.get("expertise") ?? "").split(",").map((item) => item.trim()).filter(Boolean),
    });
  }
  return (
    <section className="page-section role-dashboard mentor-dashboard">
      <header className="page-heading dashboard-hero">
        <div>
          <p className="eyebrow">MENTOR WORKSPACE</p>
          <h1>Welcome, {user?.name.split(" ")[0]}</h1>
          <p className="muted">Your assigned interns and work queues are ready for review.</p>
        </div>
        <nav className="dashboard-shortcuts" aria-label="Mentor workspace shortcuts">
          <Link className="button button-secondary" to="/mentor/tasks"><Icon name="tasks" /> View tasks</Link>
          <Link className="button button-primary" to="/mentor/submissions"><Icon name="applications" /> Review work</Link>
        </nav>
      </header>
      {profile.isError && <p className="error-message">Could not load your mentor profile.</p>}
      {analytics.isError && <p className="error-message">Could not load your mentor workload.</p>}
      <div className="metric-grid role-metric-grid">
        <DashboardMetric icon="users" label="Active interns" value={analytics.data?.activeInterns ?? "—"} note="Currently assigned" />
        <DashboardMetric icon="tasks" label="Assigned tasks" value={analytics.data?.tasks ?? "—"} note="Across your interns" />
        <DashboardMetric icon="applications" label="Pending reviews" value={analytics.data?.pendingReviews ?? "—"} note="Ready for your feedback" />
        <DashboardMetric icon="analytics" label="Evaluations" value={analytics.data?.evaluations ?? "—"} note="Across your interns" />
      </div>
      {profile.data && (
        <div className="dashboard-grid mentor-dashboard-grid">
          <div className="dashboard-stack">
            <article className="surface-card mentor-summary mentor-profile-card">
              <span className="metric-icon"><Icon name="profile" /></span>
              <div>
                <span className="status-badge success">Profile active</span>
                <h2>{String(profile.data.designation || "Mentor")}</h2>
                <p className="muted">Your role and expertise help interns find the right guidance.</p>
              </div>
              {Array.isArray(profile.data.expertise) && profile.data.expertise.length > 0 && (
                <div className="mentor-expertise" aria-label="Areas of expertise">
                  {profile.data.expertise
                    .filter((item): item is string => typeof item === "string")
                    .map((item) => <span className="status-badge accent" key={item}>{item}</span>)}
                </div>
              )}
            </article>
            <article className="surface-card section-card mentor-next-steps">
              <h2>Your mentoring workspace</h2>
              <p className="muted">Keep your interns moving forward with timely feedback and clear goals.</p>
              <div className="quick-links">
                <Link className="quick-link" to="/mentor/evaluations">
                  <span className="metric-icon"><Icon name="analytics" /></span>
                  <span><strong>Track evaluations</strong><small>Review progress and assessments</small></span>
                  <Icon className="quick-link-arrow" name="arrow" />
                </Link>
                <Link className="quick-link" to="/mentor/attendance">
                  <span className="metric-icon"><Icon name="attendance" /></span>
                  <span><strong>Manage attendance</strong><small>Keep attendance records up to date</small></span>
                  <Icon className="quick-link-arrow" name="arrow" />
                </Link>
              </div>
            </article>
          </div>
          <form className="surface-card form mentor-profile-form" onSubmit={submitProfile}>
            <div>
              <p className="eyebrow">YOUR DETAILS</p>
              <h2>Mentor profile</h2>
              <p className="muted">Share your role and focus areas with your interns.</p>
            </div>
            <label>Designation
              <input name="designation" defaultValue={String(profile.data.designation ?? "")} maxLength={120} />
            </label>
            <label>Expertise (comma separated)
              <input name="expertise" defaultValue={Array.isArray(profile.data.expertise) ? profile.data.expertise.join(", ") : ""} />
            </label>
            {profileError && <p className="error-message" role="alert">{profileError}</p>}
            {profileMessage && <p className="success-message" role="status">{profileMessage}</p>}
            <button className="button button-primary" disabled={saveProfile.isPending}>
              {saveProfile.isPending ? "Saving…" : "Save profile"}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}

export function AdminDashboard() {
  const currentUserId = useAppSelector((state) => state.auth.user?.id);
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [roleToRevoke, setRoleToRevoke] = useState<Record<string, PublicRole | "">>({});
  const [revokeReason, setRevokeReason] = useState<Record<string, string>>({});
  const [auditUserId, setAuditUserId] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState("");
  const [userPage, setUserPage] = useState(0);
  const analytics = useQuery({
    queryKey: ["admin-analytics"],
    queryFn: () => apiRequest<{
      users: number;
      students: number;
      companies: number;
      mentors: number;
      internships: number;
      applications: number;
      activeAllocations: number;
      pendingCompanies: number;
      unassignedMentors: number;
    }>("/analytics/admin"),
  });
  const users = useQuery({
    queryKey: ["admin-users", userSearch, userPage],
    queryFn: () => apiRequest<AdminUser[]>(
      `/admin/users?limit=25&skip=${userPage * 25}${userSearch ? `&search=${encodeURIComponent(userSearch)}` : ""}`,
    ),
  });
  const roleRequests = useQuery({
    queryKey: ["admin-role-requests"],
    queryFn: () => apiRequest<AdminRoleRequest[]>("/admin/role-requests?status=pending&limit=100"),
  });
  const roleAudit = useQuery({
    queryKey: ["admin-role-audit", auditUserId],
    queryFn: () => apiRequest<RoleAuditInfo[]>(`/admin/users/${auditUserId}/role-audit`),
    enabled: auditUserId !== null,
  });
  const companies = useQuery({
    queryKey: ["admin-companies"],
    queryFn: () => apiRequest<AdminCompany[]>("/admin/companies?limit=100"),
  });
  const mentors = useQuery({
    queryKey: ["admin-mentors"],
    queryFn: () => apiRequest<AdminMentor[]>("/admin/mentors?limit=100"),
  });
  const internships = useQuery({
    queryKey: ["admin-internships"],
    queryFn: () => apiRequest<AdminInternship[]>("/admin/internships?limit=100"),
  });
  const applications = useQuery({
    queryKey: ["admin-applications"],
    queryFn: () => apiRequest<AdminApplication[]>("/admin/applications?limit=100"),
  });
  const allocations = useQuery({
    queryKey: ["admin-allocations"],
    queryFn: () => apiRequest<AdminAllocation[]>("/admin/allocations?limit=100"),
  });
  const reviewRoleRequest = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "approved" | "rejected" }) =>
      apiRequest<RoleRequestInfo>(`/admin/role-requests/${id}/review`, {
        method: "PATCH",
        body: JSON.stringify({ decision }),
      }),
    onSuccess: async () => {
      setError("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-role-requests"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-users"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-companies"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-mentors"] }),
      ]);
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Could not review role request."),
  });
  const revokeRole = useMutation({
    mutationFn: ({ id, role, reason }: { id: string; role: PublicRole; reason: string }) =>
      apiRequest(`/admin/users/${id}/roles/${role}`, {
        method: "DELETE",
        body: JSON.stringify({ reason }),
      }),
    onSuccess: async (_result, variables) => {
      setError("");
      setRoleToRevoke((current) => ({ ...current, [variables.id]: "" }));
      setRevokeReason((current) => ({ ...current, [variables.id]: "" }));
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      if (auditUserId) await queryClient.invalidateQueries({ queryKey: ["admin-role-audit", auditUserId] });
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Could not revoke role."),
  });
  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "active" | "suspended" }) =>
      apiRequest(`/admin/users/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-users"] }),
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Could not update account."),
  });
  const updateVerification = useMutation({
    mutationFn: ({ id, verificationStatus }: { id: string; verificationStatus: string }) =>
      apiRequest(`/admin/companies/${id}/verification`, {
        method: "PATCH",
        body: JSON.stringify({ verificationStatus }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-companies"] }),
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Could not update company."),
  });
  const assignCompany = useMutation({
    mutationFn: ({ mentorId, companyId }: { mentorId: string; companyId: string | null }) =>
      apiRequest(`/admin/mentors/${mentorId}/company`, {
        method: "PATCH",
        body: JSON.stringify({ companyId }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin-mentors"] });
      setError("");
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Could not assign mentor."),
  });
  const metrics: { icon: IconName; label: string; value: number | string; note: string }[] = [
    { icon: "users", label: "Total users", value: analytics.data?.users ?? "—", note: "Across the platform" },
    { icon: "profile", label: "Students", value: analytics.data?.students ?? "—", note: "Registered learners" },
    { icon: "building", label: "Companies pending", value: analytics.data?.pendingCompanies ?? "—", note: "Awaiting verification" },
    { icon: "users", label: "Unassigned mentors", value: analytics.data?.unassignedMentors ?? "—", note: "Need a company match" },
    { icon: "internships", label: "Internships", value: analytics.data?.internships ?? "—", note: "Opportunities created" },
    { icon: "applications", label: "Applications", value: analytics.data?.applications ?? "—", note: "Submitted by students" },
    { icon: "attendance", label: "Active interns", value: analytics.data?.activeAllocations ?? "—", note: "Current placements" },
  ];

  const updateInternshipStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "draft" | "published" | "closed" }) =>
      apiRequest(`/admin/internships/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-internships"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-analytics"] }),
      ]);
      setError("");
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Could not update internship."),
  });

  const updateAllocationStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "active" | "completed" | "terminated" }) =>
      apiRequest(`/admin/allocations/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-allocations"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-analytics"] }),
      ]);
      setError("");
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Could not update allocation."),
  });
  return (
    <section className="page-section role-dashboard admin-dashboard">
      <header className="page-heading dashboard-hero">
        <div>
          <p className="eyebrow">ADMINISTRATION</p>
          <h1>Platform overview</h1>
          <p className="muted">A clear view of your community, access requests, and company activity.</p>
        </div>
        <nav className="dashboard-shortcuts" aria-label="Admin workspace shortcuts">
          <Link className="button button-secondary" to="/admin/files"><Icon name="documents" /> Documents</Link>
          <Link className="button button-primary" to="/admin/analytics"><Icon name="analytics" /> View analytics</Link>
        </nav>
      </header>
      {(analytics.isLoading || users.isLoading || roleRequests.isLoading || companies.isLoading || mentors.isLoading) && <p>Loading platform records…</p>}
      {(analytics.isError || users.isError || roleRequests.isError || companies.isError || mentors.isError) && (
        <p className="error-message" role="alert">Could not load all administrative records.</p>
      )}
      {error && <p className="error-message" role="alert">{error}</p>}
      <div className="metric-grid role-metric-grid admin-metric-grid">
        {metrics.map((metric) => (
          <DashboardMetric key={metric.label} {...metric} />
        ))}
      </div>
      <article className="surface-card admin-table-card">
        <h2>User access</h2>
        <div className="search-form">
          <input
            value={userSearch}
            onChange={(event) => { setUserSearch(event.target.value); setUserPage(0); }}
            placeholder="Search name or email"
            aria-label="Search users"
          />
        </div>
        <div className="table-scroll"><table>
          <thead><tr><th>Name</th><th>Email</th><th>Active role</th><th>Approved roles</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{users.data?.map((item) => (
            <tr key={item._id}>
              <td>{item.name}</td><td>{item.email}</td><td>{item.role}</td><td>{item.roles.join(", ")}</td><td>{item.status}</td>
              <td>
                {item.role !== "admin" && <button className="button button-quiet" onClick={() => {
                  const action = item.status === "active" ? "suspend" : "reactivate";
                  if (window.confirm(`Are you sure you want to ${action} ${item.name}?`)) {
                    updateStatus.mutate({
                      id: item._id,
                      status: item.status === "active" ? "suspended" : "active",
                    });
                  }
                }}>
                  {item.status === "active" ? "Suspend" : "Reactivate"}
                </button>}
                {item.roles.some((role) => publicRoles.includes(role as PublicRole)) && (
                  <div className="form">
                    <select
                      aria-label={`Role to revoke for ${item.name}`}
                      value={roleToRevoke[item._id] ?? ""}
                      onChange={(event) => {
                        const selected = publicRoles.find((role) => role === event.currentTarget.value);
                        setRoleToRevoke((current) => ({ ...current, [item._id]: selected ?? "" }));
                      }}
                    >
                      <option value="">Select role to revoke</option>
                      {item.roles.filter((role): role is PublicRole => publicRoles.includes(role as PublicRole))
                        .map((role) => <option value={role} key={role}>{role}</option>)}
                    </select>
                    <input
                      aria-label={`Reason for revoking a role from ${item.name}`}
                      placeholder="Reason (at least 8 characters)"
                      value={revokeReason[item._id] ?? ""}
                      maxLength={1000}
                      onChange={(event) => {
                        const reason = event.currentTarget.value;
                        setRevokeReason((current) => ({ ...current, [item._id]: reason }));
                      }}
                    />
                    {roleToRevoke[item._id] && (revokeReason[item._id] ?? "").trim().length < 8 && (
                      <p className="muted">Enter a reason of at least 8 characters to revoke this role.</p>
                    )}
                    <button
                      type="button"
                      className="button button-quiet"
                      disabled={item._id === currentUserId || item.roles.length <= 1 || !roleToRevoke[item._id] || (revokeReason[item._id] ?? "").trim().length < 8 || revokeRole.isPending}
                      onClick={() => {
                        const role = roleToRevoke[item._id];
                        const reason = (revokeReason[item._id] ?? "").trim();
                        if (role && window.confirm(`Revoke the ${role} role from ${item.name}?`)) {
                          revokeRole.mutate({ id: item._id, role, reason });
                        }
                      }}
                    >
                      Revoke role
                    </button>
                  </div>
                )}
                <button className="button button-quiet" onClick={() => setAuditUserId(item._id)}>
                  View role history
                </button>
              </td>
            </tr>
          ))}</tbody>
        </table></div>
        <div className="button-row" style={{ marginTop: 12 }}>
          <button
            className="button button-secondary"
            disabled={userPage === 0 || users.isLoading}
            onClick={() => setUserPage((page) => Math.max(0, page - 1))}
          >
            Previous
          </button>
          <button
            className="button button-secondary"
            disabled={!users.data || users.data.length < 25 || users.isLoading}
            onClick={() => setUserPage((page) => page + 1)}
          >
            Next
          </button>
        </div>
      </article>
      {auditUserId && (
        <article className="surface-card admin-table-card">
          <h2>Role assignment history</h2>
          <button className="button button-quiet" onClick={() => setAuditUserId(null)}>Close history</button>
          {roleAudit.isLoading && <p>Loading role history…</p>}
          {roleAudit.isError && <p className="error-message" role="alert">Could not load role history.</p>}
          {roleAudit.data?.length === 0 && <p className="muted">No role changes recorded.</p>}
          {roleAudit.data?.map((entry) => (
            <p key={entry.id}>
              {entry.action} {entry.role} · {entry.source} · {new Date(entry.createdAt).toLocaleString()}
              {entry.reason ? ` · ${entry.reason}` : ""}
            </p>
          ))}
        </article>
      )}
      <article className="surface-card admin-table-card">
        <h2>Additional role requests</h2>
        {roleRequests.data?.length === 0 && <p className="muted">No role requests are waiting for review.</p>}
        <div className="table-scroll"><table>
          <thead><tr><th>User</th><th>Requested role</th><th>Reason</th><th>Submitted</th><th>Decision</th></tr></thead>
          <tbody>{roleRequests.data?.map((request) => (
            <tr key={request.id}>
              <td>{request.user.name}<br /><span className="muted">{request.user.email}</span></td>
              <td>{request.role}</td><td>{request.reason || "—"}</td>
              <td>{new Date(request.createdAt).toLocaleDateString()}</td>
              <td>
                <button className="button button-quiet" disabled={reviewRoleRequest.isPending}
                  onClick={() => {
                    if (window.confirm(`Approve the ${request.role} role request for ${request.user.name}?`)) {
                      reviewRoleRequest.mutate({ id: request.id, decision: "approved" });
                    }
                  }}>Approve</button>
                <button className="button button-quiet" disabled={reviewRoleRequest.isPending}
                  onClick={() => {
                    if (window.confirm(`Reject the ${request.role} role request for ${request.user.name}?`)) {
                      reviewRoleRequest.mutate({ id: request.id, decision: "rejected" });
                    }
                  }}>Reject</button>
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      </article>
      <article className="surface-card admin-table-card">
        <h2>Company verification</h2>
        <div className="table-scroll"><table>
          <thead><tr><th>Company</th><th>Account</th><th>Verification</th></tr></thead>
          <tbody>{companies.data?.map((item) => (
            <tr key={item._id}>
              <td>{item.companyName}</td>
              <td>{item.userId?.name}<br /><span className="muted">{item.userId?.email}</span></td>
              <td><select aria-label={`Verification status for ${item.companyName}`}
                value={item.verificationStatus}
                onChange={(event) => {
                  if (window.confirm(`Set ${item.companyName} to ${event.target.value}?`)) {
                    updateVerification.mutate({
                      id: item._id,
                      verificationStatus: event.target.value,
                    });
                  } else {
                    event.currentTarget.value = item.verificationStatus;
                  }
                }}>
                <option value="pending">Pending</option><option value="verified">Verified</option><option value="rejected">Rejected</option>
              </select></td>
            </tr>
          ))}</tbody>
        </table></div>
      </article>
      <article className="surface-card admin-table-card">
        <h2>Mentor company assignments</h2>
        <div className="table-scroll"><table>
          <thead><tr><th>Mentor</th><th>Email</th><th>Company</th></tr></thead>
          <tbody>{mentors.data?.map((item) => (
            <tr key={item._id}>
              <td>{item.userId?.name}</td><td>{item.userId?.email}</td>
              <td><select aria-label={`Company for ${item.userId?.name ?? "mentor"}`}
                value={item.companyId?._id ?? ""}
                onChange={(event) => assignCompany.mutate({
                  mentorId: item.userId._id,
                  companyId: event.target.value || null,
                })}>
                <option value="">Unassigned</option>
                {companies.data?.map((company) => (
                  <option value={company._id} key={company._id}>{company.companyName}</option>
                ))}
              </select></td>
            </tr>
          ))}</tbody>
        </table></div>
      </article>
      <article className="surface-card admin-table-card">
        <h2>Internship management</h2>
        {internships.isLoading && <p>Loading internships…</p>}
        {internships.isError && <p className="error-message" role="alert">Could not load internships.</p>}
        <div className="table-scroll"><table>
          <thead><tr><th>Title</th><th>Company</th><th>Status</th><th>Deadline</th><th>Action</th></tr></thead>
          <tbody>{internships.data?.map((item) => (
            <tr key={item._id}>
              <td>{item.title}</td>
              <td>{item.companyId?.companyName ?? "—"}</td>
              <td>{item.status}</td>
              <td>{new Date(item.deadline).toLocaleDateString()}</td>
              <td>
                <select
                  aria-label={`Status for ${item.title}`}
                  value={item.status}
                  onChange={(event) => {
                    const status = event.target.value as "draft" | "published" | "closed";
                    if (window.confirm(`Set "${item.title}" to ${status}?`)) {
                      updateInternshipStatus.mutate({ id: item._id, status });
                    } else {
                      event.currentTarget.value = item.status;
                    }
                  }}
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                  <option value="closed">Closed</option>
                </select>
              </td>
            </tr>
          ))}</tbody>
        </table></div>
        {internships.data?.length === 0 && <p className="muted">No internships found.</p>}
      </article>
      <article className="surface-card admin-table-card">
        <h2>Application overview</h2>
        {applications.isLoading && <p>Loading applications…</p>}
        {applications.isError && <p className="error-message" role="alert">Could not load applications.</p>}
        <div className="table-scroll"><table>
          <thead><tr><th>Student</th><th>Email</th><th>Internship</th><th>Status</th><th>Applied</th></tr></thead>
          <tbody>{applications.data?.map((item) => (
            <tr key={item._id}>
              <td>{item.studentId?.name ?? "—"}</td>
              <td>{item.studentId?.email ?? "—"}</td>
              <td>{item.internshipId?.title ?? "—"}</td>
              <td>{item.status}</td>
              <td>{new Date(item.createdAt).toLocaleDateString()}</td>
            </tr>
          ))}</tbody>
        </table></div>
        {applications.data?.length === 0 && <p className="muted">No applications found.</p>}
      </article>
      <article className="surface-card admin-table-card">
        <h2>Allocation management</h2>
        {allocations.isLoading && <p>Loading allocations…</p>}
        {allocations.isError && <p className="error-message" role="alert">Could not load allocations.</p>}
        <div className="table-scroll"><table>
          <thead><tr><th>Student</th><th>Internship</th><th>Mentor</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>{allocations.data?.map((item) => (
            <tr key={item._id}>
              <td>{item.studentId?.name ?? "—"}<br /><span className="muted">{item.studentId?.email ?? ""}</span></td>
              <td>{item.internshipId?.title ?? "—"}</td>
              <td>{item.mentorId?.name ?? "Unassigned"}</td>
              <td>{item.status}</td>
              <td>
                <select
                  aria-label={`Allocation status for ${item.studentId?.name ?? "student"}`}
                  value={item.status}
                  onChange={(event) => {
                    const status = event.target.value as "active" | "completed" | "terminated";
                    if (window.confirm(`Set this allocation to ${status}?`)) {
                      updateAllocationStatus.mutate({ id: item._id, status });
                    } else {
                      event.currentTarget.value = item.status;
                    }
                  }}
                >
                  <option value="active">Active</option>
                  <option value="completed">Completed</option>
                  <option value="terminated">Terminated</option>
                </select>
              </td>
            </tr>
          ))}</tbody>
        </table></div>
        {allocations.data?.length === 0 && <p className="muted">No allocations found.</p>}
      </article>
    </section>
  );
}

interface AdminUser {
  _id: string;
  name: string;
  email: string;
  role: Role;
  roles: Role[];
  status: "active" | "suspended";
}

interface AdminCompany {
  _id: string;
  companyName: string;
  verificationStatus: "pending" | "verified" | "rejected";
  userId?: { name: string; email: string };
}

interface AdminMentor {
  _id: string;
  userId: { _id: string; name: string; email: string };
  companyId?: { _id: string; companyName: string };
}

function DashboardMetric({ icon, label, value, note }: {
  icon: IconName;
  label: string;
  value: string | number;
  note: string;
}) {
  return (
    <article className="surface-card metric role-metric">
      <div className="metric-copy">
        <span className="muted">{label}</span>
        <strong>{value}</strong>
        <span className="muted metric-note">{note}</span>
      </div>
      <span className="metric-icon"><Icon name={icon} /></span>
    </article>
  );
}

interface AdminInternship {
  _id: string;
  title: string;
  status: "draft" | "published" | "closed";
  deadline: string;
  companyId?: { companyName: string };
}

interface AdminApplication {
  _id: string;
  status: string;
  createdAt: string;
  studentId?: { name: string; email: string };
  internshipId?: { title: string };
}

interface AdminAllocation {
  _id: string;
  status: "active" | "completed" | "terminated";
  studentId?: { name: string; email: string };
  mentorId?: { name: string; email: string };
  internshipId?: { title: string };
}
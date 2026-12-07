import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { publicRoles, type AdminRoleRequest, type PublicRole, type Role, type RoleAuditInfo, type RoleRequestInfo } from "@lumora/shared-types";
import { apiRequest } from "../lib/api";
import { useAppSelector } from "../app/hooks";
import { Icon } from "../components/Icon";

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
    <section className="page-section">
      <header className="page-heading">
        <div>
          <p className="eyebrow">MENTOR WORKSPACE</p>
          <h1>Welcome, {user?.name.split(" ")[0]}</h1>
          <p className="muted">Your assigned interns and work queues are ready for review.</p>
        </div>
      </header>
      {profile.isError && <p className="error-message">Could not load your mentor profile.</p>}
      {analytics.isError && <p className="error-message">Could not load your mentor workload.</p>}
      <div className="metric-grid">
        <article className="surface-card metric"><span className="muted">Active interns</span><strong>{analytics.data?.activeInterns ?? "—"}</strong></article>
        <article className="surface-card metric"><span className="muted">Assigned tasks</span><strong>{analytics.data?.tasks ?? "—"}</strong></article>
        <article className="surface-card metric"><span className="muted">Pending reviews</span><strong>{analytics.data?.pendingReviews ?? "—"}</strong></article>
        <article className="surface-card metric"><span className="muted">Evaluations</span><strong>{analytics.data?.evaluations ?? "—"}</strong></article>
      </div>
      {profile.data && (
        <div className="dashboard-grid">
          <article className="surface-card mentor-summary">
            <span className="metric-icon"><Icon name="profile" /></span>
            <div><h2>{String(profile.data.designation || "Mentor")}</h2><p className="muted">Mentor profile active</p></div>
          </article>
          <form className="surface-card form" onSubmit={submitProfile}>
            <h2>Mentor profile</h2>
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
    queryKey: ["admin-users"],
    queryFn: () => apiRequest<AdminUser[]>("/admin/users?limit=100"),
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

  return (
    <section className="page-section">
      <header className="page-heading">
        <div>
          <p className="eyebrow">ADMINISTRATION</p>
          <h1>Platform overview</h1>
          <p className="muted">Manage access, company verification, and role assignments.</p>
        </div>
      </header>
      {(analytics.isLoading || users.isLoading || roleRequests.isLoading || companies.isLoading || mentors.isLoading) && <p>Loading platform records…</p>}
      {(analytics.isError || users.isError || roleRequests.isError || companies.isError || mentors.isError) && (
        <p className="error-message" role="alert">Could not load all administrative records.</p>
      )}
      {error && <p className="error-message" role="alert">{error}</p>}
      <div className="metric-grid">
        <article className="surface-card metric"><span className="muted">Users</span><strong>{analytics.data?.users ?? "—"}</strong></article>
        <article className="surface-card metric"><span className="muted">Students</span><strong>{analytics.data?.students ?? "—"}</strong></article>
        <article className="surface-card metric"><span className="muted">Companies pending review</span><strong>{analytics.data?.pendingCompanies ?? "—"}</strong></article>
        <article className="surface-card metric"><span className="muted">Unassigned mentors</span><strong>{analytics.data?.unassignedMentors ?? "—"}</strong></article>
        <article className="surface-card metric"><span className="muted">Internships</span><strong>{analytics.data?.internships ?? "—"}</strong></article>
        <article className="surface-card metric"><span className="muted">Applications</span><strong>{analytics.data?.applications ?? "—"}</strong></article>
        <article className="surface-card metric"><span className="muted">Active interns</span><strong>{analytics.data?.activeAllocations ?? "—"}</strong></article>
      </div>
      <article className="surface-card admin-table-card">
        <h2>User access</h2>
        <div className="table-scroll"><table>
          <thead><tr><th>Name</th><th>Email</th><th>Active role</th><th>Approved roles</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{users.data?.map((item) => (
            <tr key={item._id}>
              <td>{item.name}</td><td>{item.email}</td><td>{item.role}</td><td>{item.roles.join(", ")}</td><td>{item.status}</td>
              <td>
                {item.role !== "admin" && <button className="button button-quiet" onClick={() => updateStatus.mutate({
                  id: item._id,
                  status: item.status === "active" ? "suspended" : "active",
                })}>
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
                        if (role) revokeRole.mutate({ id: item._id, role, reason });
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
                  onClick={() => reviewRoleRequest.mutate({ id: request.id, decision: "approved" })}>Approve</button>
                <button className="button button-quiet" disabled={reviewRoleRequest.isPending}
                  onClick={() => reviewRoleRequest.mutate({ id: request.id, decision: "rejected" })}>Reject</button>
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
                onChange={(event) => updateVerification.mutate({
                  id: item._id,
                  verificationStatus: event.target.value,
                })}>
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

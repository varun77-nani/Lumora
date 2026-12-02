import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { apiRequest } from "../lib/api";
import { useAppSelector } from "../app/hooks";

export function MentorDashboard() {
  const { user } = useAppSelector((state) => state.auth);
  const profile = useQuery({
    queryKey: ["mentor-profile"],
    queryFn: () => apiRequest<Record<string, unknown>>("/mentors/me"),
  });
  return (
    <section className="page-section">
      <p className="eyebrow">MENTOR DASHBOARD</p>
      <h1>Welcome, {user?.name}</h1>
      <p className="muted">Your assigned interns and work queues will appear here.</p>
      {profile.isError && <p className="error-message">Could not load your mentor profile.</p>}
      {profile.data && <article className="surface-card"><h2>{String(profile.data.designation || "Mentor")}</h2><p>Profile ready</p></article>}
    </section>
  );
}

export function AdminDashboard() {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const users = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => apiRequest<AdminUser[]>("/admin/users?limit=100"),
  });
  const companies = useQuery({
    queryKey: ["admin-companies"],
    queryFn: () => apiRequest<AdminCompany[]>("/admin/companies?limit=100"),
  });
  const mentors = useQuery({
    queryKey: ["admin-mentors"],
    queryFn: () => apiRequest<AdminMentor[]>("/admin/mentors?limit=100"),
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
      <p className="eyebrow">ADMINISTRATION</p>
      <h1>Platform overview</h1>
      {(users.isLoading || companies.isLoading || mentors.isLoading) && <p>Loading platform records…</p>}
      {(users.isError || companies.isError || mentors.isError) && (
        <p className="error-message" role="alert">Could not load all administrative records.</p>
      )}
      {error && <p className="error-message" role="alert">{error}</p>}
      <div className="metric-grid">
        <article className="surface-card metric"><span className="muted">Users</span><strong>{users.data?.length ?? "—"}</strong></article>
        <article className="surface-card metric"><span className="muted">Companies pending review</span><strong>{companies.data?.filter((item) => item.verificationStatus === "pending").length ?? "—"}</strong></article>
        <article className="surface-card metric"><span className="muted">Unassigned mentors</span><strong>{mentors.data?.filter((item) => !item.companyId).length ?? "—"}</strong></article>
      </div>
      <article className="surface-card admin-table-card">
        <h2>User access</h2>
        <div className="table-scroll"><table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>{users.data?.map((item) => (
            <tr key={item._id}>
              <td>{item.name}</td><td>{item.email}</td><td>{item.role}</td><td>{item.status}</td>
              <td>{item.role !== "admin" && (
                <button className="button button-quiet" onClick={() => updateStatus.mutate({
                  id: item._id,
                  status: item.status === "active" ? "suspended" : "active",
                })}>
                  {item.status === "active" ? "Suspend" : "Reactivate"}
                </button>
              )}</td>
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
  role: string;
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

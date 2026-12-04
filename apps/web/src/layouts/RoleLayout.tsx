import { useState, type FormEvent } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { publicRoles, type PublicRole, type Role, type RoleRequestInfo } from "@lumora/shared-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { signOut, switchActiveRole } from "../features/auth/authSlice";
import { apiRequest } from "../lib/api";

const navigation = {
  student: [
    ["/student", "Overview"],
    ["/student/internships", "Find internships"],
    ["/student/applications", "Applications"],
    ["/student/profile", "My profile"],
    ["/student/tasks", "Tasks"],
    ["/student/attendance", "Attendance"],
    ["/student/evaluations", "Evaluations"],
    ["/student/certificates", "Certificates"],
    ["/student/analytics", "Progress"],
    ["/student/chat", "Chat"],
    ["/student/notifications", "Notifications"],
  ],
  company: [
    ["/company", "Overview"],
    ["/company/internships", "Internships"],
    ["/company/applications", "Applications"],
    ["/company/allocations", "Interns & mentors"],
    ["/company/profile", "Company profile"],
    ["/company/chat", "Chat"],
    ["/company/notifications", "Notifications"],
    ["/company/analytics", "Analytics"],
  ],
  mentor: [
    ["/mentor", "Overview"],
    ["/mentor/tasks", "Tasks"],
    ["/mentor/evaluations", "Evaluations"],
    ["/mentor/submissions", "Review work"],
    ["/mentor/attendance", "Attendance"],
    ["/mentor/chat", "Chat"],
    ["/mentor/notifications", "Notifications"],
  ],
  admin: [["/admin", "Platform overview"], ["/admin/analytics", "Analytics"]],
} as const;

export function RoleLayout() {
  const { user } = useAppSelector((state) => state.auth);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [roleError, setRoleError] = useState("");
  const [requestError, setRequestError] = useState("");
  const [requestRole, setRequestRole] = useState<PublicRole | "">("");
  const [requestReason, setRequestReason] = useState("");

  const roleRequests = useQuery({
    queryKey: ["auth-role-requests", user?.id],
    queryFn: () => apiRequest<RoleRequestInfo[]>("/auth/role-requests"),
  });
  const createRoleRequest = useMutation({
    mutationFn: (request: { role: PublicRole; reason?: string }) =>
      apiRequest<RoleRequestInfo>("/auth/role-requests", {
        method: "POST",
        body: JSON.stringify(request),
      }),
    onSuccess: async () => {
      setRequestError("");
      setRequestRole("");
      setRequestReason("");
      await queryClient.invalidateQueries({ queryKey: ["auth-role-requests", user?.id] });
    },
    onError: (reason) => setRequestError(reason instanceof Error ? reason.message : "Could not request this role."),
  });

  if (!user) return null;

  const links = navigation[user.role];
  const requestableRoles = publicRoles.filter((role) =>
    !user.roles.includes(role) &&
    !roleRequests.data?.some((request) => request.role === role && request.status === "pending"),
  );

  async function changeRole(role: Role) {
    setRoleError("");
    try {
      await dispatch(switchActiveRole(role)).unwrap();
      navigate(`/${role}`);
    } catch (reason) {
      setRoleError(typeof reason === "string" ? reason : "Could not switch roles.");
    }
  }

  function submitRoleRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!requestRole) return;
    const reason = requestReason.trim();
    createRoleRequest.mutate({
      role: requestRole,
      ...(reason ? { reason } : {}),
    });
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href={`/${user.role}`}><span className="brand-mark">L</span>Lumora</a>
        <p className="account-name">{user.name}<span>{user.role}</span></p>
        {user.roles.length > 1 && (
          <label>
            Switch dashboard
            <select
              aria-label="Switch dashboard"
              value={user.role}
              onChange={(event) => {
                const nextRole = user.roles.find((role) => role === event.currentTarget.value);
                if (nextRole) void changeRole(nextRole);
              }}
            >
              {user.roles.map((role) => <option value={role} key={role}>{role}</option>)}
            </select>
          </label>
        )}
        {roleError && <p className="error-message" role="alert">{roleError}</p>}
        {requestableRoles.length > 0 && (
          <form className="form" onSubmit={submitRoleRequest}>
            <label>
              Request another role
              <select
                aria-label="Role to request"
                required
                value={requestRole}
                onChange={(event) => {
                  const nextRole = publicRoles.find((role) => role === event.currentTarget.value);
                  setRequestRole(nextRole ?? "");
                }}
              >
                <option value="">Select a role</option>
                {requestableRoles.map((role) => <option value={role} key={role}>{role}</option>)}
              </select>
            </label>
            <label>
              Reason (optional)
              <textarea
                value={requestReason}
                onChange={(event) => setRequestReason(event.currentTarget.value)}
                maxLength={500}
              />
            </label>
            {requestError && <p className="error-message" role="alert">{requestError}</p>}
            <button className="button button-quiet" disabled={createRoleRequest.isPending}>
              {createRoleRequest.isPending ? "Submitting…" : "Submit request"}
            </button>
          </form>
        )}
        {roleRequests.isError && <p className="error-message" role="alert">Could not load role requests.</p>}
        {roleRequests.data?.map((request) => (
          <p className="muted" key={request.id}>
            {request.role} access request: {request.status}
            {request.reviewNote ? ` — ${request.reviewNote}` : ""}
          </p>
        ))}
        <nav className="navigation">
          {links.map(([href, label]) => (
            <NavLink key={href} to={href} end className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
              {label}
            </NavLink>
          ))}
        </nav>
        <button
          className="button button-quiet signout"
          onClick={async () => {
            await dispatch(signOut());
            navigate("/login");
          }}
        >
          Sign out
        </button>
      </aside>
      <main className="content"><Outlet /></main>
    </div>
  );
}

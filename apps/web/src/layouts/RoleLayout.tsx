import { useState, type FormEvent } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { publicRoles, type PublicRole, type Role, type RoleRequestInfo } from "@lumora/shared-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { signOut, switchActiveRole } from "../features/auth/authSlice";
import { apiRequest } from "../lib/api";
import { Icon } from "../components/Icon";
import { LogoMark } from "../components/LogoMark";
import { ThemeToggle } from "../components/ThemeToggle";

const navigation = {
  student: [
    ["/student", "Overview", "overview"],
    ["/student/internships", "Find internships", "internships"],
    ["/student/applications", "Applications", "applications"],
    ["/student/profile", "My profile", "profile"],
    ["/student/tasks", "Tasks", "tasks"],
    ["/student/attendance", "Attendance", "attendance"],
    ["/student/files", "Documents", "documents"],
    ["/student/certificates", "Certificates", "certificates"],
    ["/student/evaluations", "Evaluations", "analytics"],
    ["/student/notifications", "Notifications", "notifications"],
    ["/student/analytics", "Progress", "analytics"],
    ["/student/chat", "Chat", "chat"],
  ],
  company: [
    ["/company", "Overview", "overview"],
    ["/company/internships", "Internships", "internships"],
    ["/company/applications", "Candidates", "applications"],
    ["/company/allocations", "Interns & mentors", "users"],
    ["/company/profile", "Company profile", "building"],
    ["/company/files", "Documents", "documents"],
    ["/company/notifications", "Notifications", "notifications"],
    ["/company/analytics", "Analytics", "analytics"],
    ["/company/chat", "Chat", "chat"],
  ],
  mentor: [
    ["/mentor", "Overview", "overview"],
    ["/mentor/tasks", "Tasks", "tasks"],
    ["/mentor/submissions", "Review work", "applications"],
    ["/mentor/evaluations", "Evaluations", "analytics"],
    ["/mentor/attendance", "Attendance", "attendance"],
    ["/mentor/files", "Documents", "documents"],
    ["/mentor/notifications", "Notifications", "notifications"],
    ["/mentor/chat", "Chat", "chat"],
  ],
  admin: [
    ["/admin", "Platform overview", "overview"],
    ["/admin/analytics", "Analytics", "analytics"],
    ["/admin/files", "Documents", "documents"],
  ],
} as const;

export function RoleLayout() {
  const { user } = useAppSelector((state) => state.auth);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [navigationOpen, setNavigationOpen] = useState(false);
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
  const basePath = `/${user.role}`;
  const currentTitle = links.find(([href]) => href === location.pathname)?.[1] ?? "Lumora";
  const requestableRoles = publicRoles.filter((role) =>
    !user.roles.includes(role) &&
    !roleRequests.data?.some((request) => request.role === role && request.status === "pending"),
  );
  const initials = user.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("");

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
    <div className={`app-shell${navigationOpen ? " nav-expanded mobile-nav-open" : ""}`}>
      {navigationOpen && <button className="mobile-overlay" aria-label="Close navigation" onClick={() => setNavigationOpen(false)} />}
      <aside className="sidebar">
        <a className="brand sidebar-brand" href={basePath}>
          <LogoMark />
          <span className="brand-word">Lumora</span>
        </a>
        <div className="profile-card">
          <span className="avatar">{initials || "U"}</span>
          <div className="profile-copy">
            <strong>{user.name}</strong>
            <span className="profile-role">{user.role === "company" ? "Hiring team" : user.role}</span>
            <span className="profile-status"><i /> Active account</span>
          </div>
        </div>
        {user.roles.length > 1 && (
          <div className="role-switcher">
            <label htmlFor="role-switch">Switch workspace</label>
            <select
              id="role-switch"
              aria-label="Switch dashboard"
              value={user.role}
              onChange={(event) => {
                const nextRole = user.roles.find((role) => role === event.currentTarget.value);
                if (nextRole) void changeRole(nextRole);
              }}
            >
              {user.roles.map((role) => <option value={role} key={role}>{role}</option>)}
            </select>
          </div>
        )}
        {roleError && <p className="error-message" role="alert">{roleError}</p>}
        <nav className="navigation">
          <p className="nav-section-label">Workspace</p>
          {links.map(([href, label, icon]) => (
            <NavLink
              key={href}
              to={href}
              end
              onClick={() => setNavigationOpen(false)}
              className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}
              title={label}
            >
              <Icon name={icon} />
              <span className="nav-label">{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <NavLink
            to={`${basePath}/security`}
            onClick={() => setNavigationOpen(false)}
            className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}
            title="Settings"
          >
            <Icon name="settings" />
            <span className="nav-label">Settings</span>
          </NavLink>
          <details className="sidebar-request">
            <summary>Role access requests</summary>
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
                <button className="button button-secondary" disabled={createRoleRequest.isPending}>
                  {createRoleRequest.isPending ? "Submitting…" : "Submit request"}
                </button>
              </form>
            )}
            {roleRequests.isError && <p className="error-message" role="alert">Could not load role requests.</p>}
            {roleRequests.data?.map((request) => (
              <p className="role-request-info" key={request.id}>
                {request.role} · {request.status}{request.reviewNote ? ` · ${request.reviewNote}` : ""}
              </p>
            ))}
          </details>
          <button
            className="button button-quiet signout"
            onClick={async () => {
              await dispatch(signOut());
              navigate("/login");
            }}
          >
            <Icon name="logout" />
            <span className="nav-label">Sign out</span>
          </button>
        </div>
      </aside>
      <main className="content">
        <header className="app-topbar">
          <div className="topbar-start">
            <button
              className="menu-toggle"
              aria-label={navigationOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={navigationOpen}
              onClick={() => setNavigationOpen((open) => !open)}
            >
              <Icon name={navigationOpen ? "close" : "menu"} />
            </button>
            <p className="topbar-title">{currentTitle}</p>
          </div>
          <div className="topbar-actions">
            <ThemeToggle />
            <NavLink className="topbar-icon" to={`${basePath}/notifications`} aria-label="Notifications">
              <Icon name="notifications" />
            </NavLink>
            <div className="topbar-user">
              <span className="avatar avatar-small">{initials || "U"}</span>
              <span>{user.name}</span>
            </div>
          </div>
        </header>
        <Outlet />
      </main>
    </div>
  );
}

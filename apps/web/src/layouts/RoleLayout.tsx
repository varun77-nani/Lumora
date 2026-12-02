import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { signOut } from "../features/auth/authSlice";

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
  if (!user) return null;

  const links = navigation[user.role];
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href={`/${user.role}`}><span className="brand-mark">L</span>Lumora</a>
        <p className="account-name">{user.name}<span>{user.role}</span></p>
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

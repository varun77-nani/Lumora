import { Navigate, Outlet, useLocation } from "react-router-dom";
import type { Role } from "@lumora/shared-types";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { loadSession } from "../features/auth/authSlice";

export function RoleGuard({ role }: { role: Role }) {
  const { user, status } = useAppSelector((state) => state.auth);
  const dispatch = useAppDispatch();
  const location = useLocation();

  if (status === "loading") return <main className="page"><p>Loading your Lumora account…</p></main>;
  if (status === "error") {
    return (
      <main className="page">
        <p className="error-message" role="alert">Could not verify your session. Check your connection and try again.</p>
        <button className="button button-secondary" onClick={() => void dispatch(loadSession())}>Retry</button>
      </main>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (!user.roles.includes(role) || user.role !== role) {
    return <Navigate to={`/${user.role}`} replace />;
  }
  return <Outlet />;
}

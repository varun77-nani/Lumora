import { Navigate, Outlet, useLocation } from "react-router-dom";
import type { Role } from "@lumora/shared-types";
import { useAppSelector } from "../app/hooks";

export function RoleGuard({ role }: { role: Role }) {
  const { user, status } = useAppSelector((state) => state.auth);
  const location = useLocation();

  if (status === "loading") return <main className="page"><p>Loading your Lumora account…</p></main>;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (!user.roles.includes(role) || user.role !== role) {
    return <Navigate to={`/${user.role}`} replace />;
  }
  return <Outlet />;
}

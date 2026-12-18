import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { roleHomePath } from '../config/demo';

export default function ProtectedRoute({ roles }) {
  const { user, loading, isAuthed } = useAuth();
  if (loading) {
    return (
      <div className="portal flex min-h-screen items-center justify-center">
        <div className="text-center">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-navy text-lg font-extrabold text-accent">W</span>
          <p className="mt-3 text-sm font-medium text-slate-500">Loading your workspace…</p>
        </div>
      </div>
    );
  }
  if (!isAuthed) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={roleHomePath(user.role)} replace />;
  return <Outlet />;
}

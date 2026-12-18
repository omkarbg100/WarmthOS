import { Link, NavLink, Outlet } from 'react-router-dom';
import { Flame } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const roleLinks = {
  CITIZEN: [['/citizen', 'My Requests'], ['/citizen/new', 'Request Help'], ['/notifications', 'Notifications']],
  NGO: [['/ngo', 'Dashboard'], ['/drives', 'Blanket Run'], ['/ngo/inventory', 'Inventory'], ['/ngo/recommendations', 'Recommendations'], ['/notifications', 'Notifications']],
  VOLUNTEER: [['/volunteer', 'My Assignments'], ['/drives', 'Blanket Run'], ['/volunteer/profile', 'Profile'], ['/notifications', 'Notifications']],
  ADMIN: [['/admin', 'Operations'], ['/drives', 'Blanket Run'], ['/admin/ngos', 'NGO Verification'], ['/admin/approvals', 'Approvals'], ['/admin/audit', 'Audit Logs'], ['/notifications', 'Notifications']],
};

export default function Layout() {
  const { user, logout } = useAuth();
  const links = roleLinks[user?.role] || [];
  const home = ({ ADMIN: '/admin', NGO: '/ngo', VOLUNTEER: '/volunteer', CITIZEN: '/citizen' }[user?.role] || '/');
  return (
    <div className="min-h-screen bg-slate-950">
      <header className="border-b border-slate-800 bg-slate-950/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4">
          <Link to={home} className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-navy">
              <Flame size={16} strokeWidth={2.4} />
            </span>
            <span className="text-lg font-bold tracking-tight">WarmthOS</span>
            <span className="ml-2 rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">{user?.role}</span>
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <Link to="/" className="hidden text-slate-400 hover:text-amber-300 sm:block">Home</Link>
            <Link to="/past-drives" className="hidden text-slate-400 hover:text-amber-300 sm:block">Past Drives</Link>
            <span className="hidden text-slate-400 sm:block">{user?.email}</span>
            <button className="btn-secondary" onClick={logout}>Logout</button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 pb-3">
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end className={({isActive}) => `rounded-full px-3 py-1.5 text-sm ${isActive ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{label}</NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6"><Outlet /></main>
    </div>
  );
}

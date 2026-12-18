import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity, Bell, Building2, ClipboardCheck, ClipboardList, FileClock, Flame, Gauge,
  HandCoins, HeartHandshake, History, Home, LayoutDashboard, LifeBuoy, LogOut, Map,
  Menu, Package, PieChart, Settings, ShieldCheck, UserCircle, Users, X,
} from 'lucide-react';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { useActiveNgo } from '../../hooks/useActiveNgo';
import { initials } from '../../utils/format';

const ROLE_META = {
  NGO: { label: 'NGO Coordinator', workspace: 'NGO Operations', icon: Building2 },
  VOLUNTEER: { label: 'Volunteer', workspace: 'Volunteer Hub', icon: HeartHandshake },
  CITIZEN: { label: 'Citizen', workspace: 'Citizen Care', icon: LifeBuoy },
  ADMIN: { label: 'Administrator', workspace: 'Platform Command', icon: ShieldCheck },
};

const NAV = {
  NGO: [
    { to: '/ngo', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/ngo/map', label: 'Live Relief Map', icon: Map },
    { to: '/ngo/requests', label: 'Incoming Requests', icon: ClipboardList },
    { to: '/ngo/blanket-run', label: 'Blanket Run', icon: Package },
    { to: '/ngo/inventory', label: 'Inventory', icon: Package },
    { to: '/ngo/volunteers', label: 'Volunteers', icon: Users },
    { to: '/ngo/assignments', label: 'Assignments', icon: ClipboardCheck },
    { to: '/ngo/analytics', label: 'Analytics', icon: PieChart },
    { to: '/ngo/settings', label: 'Organization Settings', icon: Settings },
  ],
  VOLUNTEER: [
    { to: '/volunteer', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/volunteer/tasks', label: 'Available Tasks', icon: ClipboardList },
    { to: '/volunteer/assignments', label: 'My Assignments', icon: ClipboardCheck },
    { to: '/volunteer/map', label: 'Delivery Map', icon: Map },
    { to: '/volunteer/history', label: 'History', icon: History },
    { to: '/volunteer/profile', label: 'Profile', icon: UserCircle },
  ],
  CITIZEN: [
    { to: '/citizen', label: 'Home', icon: Home, end: true },
    { to: '/citizen/new', label: 'Request Assistance', icon: HandCoins },
    { to: '/citizen/requests', label: 'My Requests', icon: ClipboardList },
    { to: '/citizen/shelters', label: 'Nearby Shelters', icon: LifeBuoy },
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/citizen/profile', label: 'Profile', icon: UserCircle },
  ],
  ADMIN: [
    { to: '/admin', label: 'Command Center', icon: Gauge, end: true },
    { to: '/admin/intelligence', label: 'Regional Intelligence', icon: Map },
    { to: '/admin/ngos', label: 'NGO Verification', icon: ShieldCheck },
    { to: '/admin/users', label: 'User Management', icon: Users },
    { to: '/admin/analytics', label: 'Platform Analytics', icon: PieChart },
    { to: '/admin/audit', label: 'Audit Logs', icon: FileClock },
    { to: '/admin/system', label: 'System Health', icon: Activity },
  ],
};

function NgoSwitcher() {
  const { ngos, ngoId, setActiveNgoId } = useActiveNgo();
  if (ngos.length === 0) return null;
  return (
    <label className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm md:flex">
      <Building2 size={14} className="text-accent" />
      <span className="sr-only">Active organization</span>
      <select
        value={ngoId}
        onChange={(event) => setActiveNgoId(event.target.value)}
        className="max-w-[180px] cursor-pointer bg-transparent text-xs font-semibold text-navy outline-none"
      >
        {ngos.map((ngo) => <option key={ngo.ngoId} value={ngo.ngoId}>{ngo.name}</option>)}
      </select>
    </label>
  );
}

function SidebarContent({ user, nav, meta, onNavigate, onLogout }) {
  const RoleIcon = meta.icon;
  return (
    <div className="flex h-full flex-col bg-navy text-white">
      <div className="flex items-center gap-3 px-5 pb-5 pt-6">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-navy shadow-lg shadow-black/20">
          <Flame size={21} strokeWidth={2.4} />
        </span>
        <div>
          <p className="text-lg font-extrabold leading-none tracking-tight">Warmth<span className="text-accent">OS</span></p>
          <p className="mt-1 text-[10px] font-medium uppercase tracking-[0.16em] text-slate-400">{meta.workspace}</p>
        </div>
      </div>

      <div className="mx-4 mb-5 rounded-xl border border-white/10 bg-white/[0.04] p-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-accent">
            <RoleIcon size={15} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">{user?.name || 'Workspace member'}</p>
            <p className="truncate text-[10px] text-slate-400">{meta.label}</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        <p className="px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">Workspace</p>
        {nav.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} onClick={onNavigate} className="sidebar-link">
            <Icon size={17} className="shrink-0" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-white/10 p-3">
        <div className="mb-2 flex items-center gap-2.5 rounded-xl px-3 py-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-extrabold text-navy">
            {initials(user?.name || user?.email)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">{user?.name || 'Member'}</p>
            <p className="truncate text-[10px] text-slate-400">{user?.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-white/[0.07] hover:text-white"
        >
          <LogOut size={16} /> Sign out
        </button>
        <p className="mt-2 px-3 text-[10px] leading-relaxed text-slate-500">AI advises. People decide. Every dispatch is human-approved.</p>
      </div>
    </div>
  );
}

export default function PortalLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const role = user?.role || 'CITIZEN';
  const meta = ROLE_META[role] || ROLE_META.CITIZEN;
  const nav = NAV[role] || NAV.CITIZEN;

  const { data: notifications = [] } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await api.get('/notifications')).data.notifications || [],
    refetchInterval: 30000,
  });
  const unread = notifications.filter((item) => !item.read).length;

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="portal">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] lg:block">
        <SidebarContent user={user} nav={nav} meta={meta} onNavigate={() => {}} onLogout={handleLogout} />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-[1000] lg:hidden">
          <button type="button" aria-label="Close navigation" className="absolute inset-0 bg-navy/50 backdrop-blur-[2px]" onClick={() => setMobileOpen(false)} />
          <aside className="relative h-full w-[280px] shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-5 z-10 rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white"
              aria-label="Close menu"
            >
              <X size={18} />
            </button>
            <SidebarContent user={user} nav={nav} meta={meta} onNavigate={() => setMobileOpen(false)} onLogout={handleLogout} />
          </aside>
        </div>
      )}

      <div className="lg:pl-[264px]">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200/80 bg-canvas/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm lg:hidden"
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-navy">{meta.workspace}</p>
              <p className="hidden items-center gap-1.5 text-[11px] text-slate-500 sm:flex">
                <span className="portal-live-dot h-1.5 w-1.5 rounded-full bg-verified" />
                Live coordination workspace
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            {role === 'NGO' && <NgoSwitcher />}
            <span className="hidden rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 shadow-sm sm:inline-flex">
              {meta.label}
            </span>
            <NavLink
              to="/notifications"
              className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:text-navy"
              aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
            >
              <Bell size={17} />
              {unread > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-extrabold text-navy shadow">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </NavLink>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, X, Flame } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const links = [
  ['/', 'Home'],
  ['/about', 'About'],
  ['/work', 'What We Do'],
  ['/past-drives', 'Past Drives'],
  ['/memories', 'Memories'],
  ['/network', 'Our Network'],
];

export default function PublicNav({ light = false }) {
  const { user } = useAuth() || {};
  const [open, setOpen] = useState(false);
  const dash = user ? ({ ADMIN: '/admin', NGO: '/ngo', VOLUNTEER: '/volunteer', CITIZEN: '/citizen' }[user.role] || '/citizen') : '/login';
  const headerTone = light
    ? 'border-slate-200/80 bg-canvas/90 text-navy'
    : 'border-white/5 bg-slate-950/80 text-slate-100';
  const navTone = light ? 'gap-1 text-sm text-slate-600' : 'gap-8 text-sm text-slate-300';
  const mobileTone = light ? 'border-slate-200 bg-canvas text-navy' : 'border-slate-800 bg-slate-950';

  const linkClass = ({ isActive }) => `rounded-full px-3 py-1.5 transition ${
    light
      ? isActive ? 'bg-white font-semibold text-navy shadow-sm' : 'hover:bg-white/70 hover:text-navy'
      : isActive ? 'text-amber-300' : 'hover:text-amber-300'
  }`;

  return (
    <header className={`fixed inset-x-0 top-0 z-50 border-b backdrop-blur-xl ${headerTone}`}>
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-navy shadow-[0_4px_14px_rgba(233,154,67,0.35)]">
            <Flame size={18} strokeWidth={2.4} />
          </span>
          <span className="text-xl font-bold tracking-tight">Warmth<span className={light ? 'text-accent' : 'text-amber-400'}>OS</span></span>
        </Link>
        <nav className={`hidden items-center md:flex ${navTone}`}>
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'} className={linkClass}>{label}</NavLink>
          ))}
        </nav>
        <div className="hidden items-center gap-3 md:flex">
          {user ? <Link to={dash} className="btn-primary">Go to Dashboard</Link> : <><Link to="/login" className="btn-secondary">Sign in</Link><Link to="/register" className="btn-primary">Get Started</Link></>}
        </div>
        <button className={light ? 'text-slate-700 md:hidden' : 'text-slate-200 md:hidden'} onClick={() => setOpen(v => !v)} aria-label="Toggle menu">{open ? <X /> : <Menu />}</button>
      </div>
      {open && (
        <div className={`space-y-3 border-t px-4 py-4 text-sm md:hidden ${mobileTone}`}>
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)} className={(state) => `block ${linkClass(state)}`}>{label}</NavLink>
          ))}
          <div className="flex gap-3 pt-2">
            {user ? <Link to={dash} className="btn-primary w-full">Dashboard</Link> : <><Link to="/login" className="btn-secondary flex-1">Sign in</Link><Link to="/register" className="btn-primary flex-1">Get Started</Link></>}
          </div>
        </div>
      )}
    </header>
  );
}

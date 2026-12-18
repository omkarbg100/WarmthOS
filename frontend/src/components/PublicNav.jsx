import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const links = [
  ['/', 'Home'],
  ['/about', 'About'],
  ['/work', 'What We Do'],
  ['/past-drives', 'Past Drives'],
  ['/memories', 'Memories'],
  ['/network', 'Our Network'],
];

export default function PublicNav() {
  const { user } = useAuth() || {};
  const [open, setOpen] = useState(false);
  const dash = user ? ({ ADMIN: '/admin', NGO: '/ngo', VOLUNTEER: '/volunteer', CITIZEN: '/citizen' }[user.role] || '/citizen') : '/login';

  return (
    <header className="fixed top-0 inset-x-0 z-50 border-b border-white/5 bg-slate-950/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4">
        <Link to="/" className="flex items-center gap-2">
          <span className="inline-block h-3 w-3 rounded-full bg-amber-400 shadow-[0_0_18px_rgba(251,191,36,0.9)]" />
          <span className="text-xl font-bold tracking-tight">Warmth<span className="text-amber-400">OS</span></span>
        </Link>
        <nav className="hidden md:flex items-center gap-8 text-sm text-slate-300">
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `transition hover:text-amber-300 ${isActive ? 'text-amber-300' : ''}`}>{label}</NavLink>
          ))}
        </nav>
        <div className="hidden md:flex items-center gap-3">
          {user ? <Link to={dash} className="btn-primary">Go to Dashboard</Link> : <><Link to="/login" className="btn-secondary">Sign in</Link><Link to="/register" className="btn-primary">Get Started</Link></>}
        </div>
        <button className="md:hidden text-slate-200" onClick={() => setOpen(v => !v)} aria-label="Toggle menu">{open ? <X /> : <Menu />}</button>
      </div>
      {open && (
        <div className="md:hidden border-t border-slate-800 bg-slate-950 px-4 py-4 space-y-3 text-sm">
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)} className={({ isActive }) => `block hover:text-amber-300 ${isActive ? 'text-amber-300' : 'text-slate-300'}`}>{label}</NavLink>
          ))}
          <div className="pt-2 flex gap-3">
            {user ? <Link to={dash} className="btn-primary w-full">Dashboard</Link> : <><Link to="/login" className="btn-secondary flex-1">Sign in</Link><Link to="/register" className="btn-primary flex-1">Get Started</Link></>}
          </div>
        </div>
      )}
    </header>
  );
}

import { Link } from 'react-router-dom';
import { HeartHandshake, Flame } from 'lucide-react';

export default function PublicFooter({ light = false }) {
  const shellTone = light ? 'border-slate-200 bg-white text-navy' : 'border-slate-800 bg-slate-950 text-slate-100';
  const bodyTone = light ? 'text-slate-500' : 'text-slate-400';
  const linkTone = light ? 'hover:text-accent' : 'hover:text-amber-300';
  const accentTone = light ? 'text-accent' : 'text-amber-400';

  return (
    <footer className={`border-t ${shellTone}`}>
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 md:grid-cols-4">
        <div className="md:col-span-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-navy">
              <Flame size={16} strokeWidth={2.4} />
            </span>
            <span className="text-xl font-bold">Warmth<span className={accentTone}>OS</span></span>
          </div>
          <p className={`mt-4 max-w-sm leading-relaxed ${bodyTone}`}>An AI-powered winter relief coordination platform connecting communities to care, faster and with dignity.</p>
        </div>
        <div>
          <p className={`font-semibold ${light ? 'text-navy' : 'text-slate-100'}`}>Platform</p>
          <ul className={`mt-4 space-y-2 text-sm ${bodyTone}`}>
            <li><Link to="/about" className={linkTone}>About</Link></li>
            <li><Link to="/work" className={linkTone}>What We Do</Link></li>
            <li><Link to="/past-drives" className={linkTone}>Past Drives</Link></li>
            <li><Link to="/memories" className={linkTone}>Memories</Link></li>
          </ul>
        </div>
        <div>
          <p className={`font-semibold ${light ? 'text-navy' : 'text-slate-100'}`}>Get Involved</p>
          <ul className={`mt-4 space-y-2 text-sm ${bodyTone}`}>
            <li><Link to="/register" className={linkTone}>Create an account</Link></li>
            <li><Link to="/login" className={linkTone}>Sign in</Link></li>
            <li><Link to="/network" className={linkTone}>Our Network</Link></li>
          </ul>
        </div>
      </div>
      <div className={`border-t ${light ? 'border-slate-200' : 'border-slate-800'}`}>
        <div className={`mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-5 text-sm sm:flex-row ${bodyTone}`}>
          <p>© 2026 WarmthOS. Built with care for the community.</p>
          <p className="flex items-center gap-1">Made with <HeartHandshake size={14} className={accentTone} /> for those who need it most.</p>
        </div>
      </div>
    </footer>
  );
}

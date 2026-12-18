import { Link } from 'react-router-dom';
import { HeartHandshake } from 'lucide-react';

export default function PublicFooter() {
  return (
    <footer className="border-t border-slate-800 bg-slate-950">
      <div className="mx-auto max-w-7xl px-4 py-14 grid md:grid-cols-4 gap-10">
        <div className="md:col-span-2">
          <div className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-full bg-amber-400" />
            <span className="text-xl font-bold">Warmth<span className="text-amber-400">OS</span></span>
          </div>
          <p className="mt-4 text-slate-400 max-w-sm leading-relaxed">An AI-powered winter relief coordination platform connecting communities to care, faster and with dignity.</p>
        </div>
        <div>
          <p className="font-semibold text-slate-100">Platform</p>
          <ul className="mt-4 space-y-2 text-sm text-slate-400">
            <li><Link to="/about" className="hover:text-amber-300">About</Link></li>
            <li><Link to="/work" className="hover:text-amber-300">What We Do</Link></li>
            <li><Link to="/drives" className="hover:text-amber-300">Past Drives</Link></li>
            <li><Link to="/memories" className="hover:text-amber-300">Memories</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-semibold text-slate-100">Get Involved</p>
          <ul className="mt-4 space-y-2 text-sm text-slate-400">
            <li><Link to="/register" className="hover:text-amber-300">Create an account</Link></li>
            <li><Link to="/login" className="hover:text-amber-300">Sign in</Link></li>
            <li><Link to="/network" className="hover:text-amber-300">Our Network</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-slate-800">
        <div className="mx-auto max-w-7xl px-4 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-sm text-slate-500">
          <p>© 2026 WarmthOS. Built with care for the community.</p>
          <p className="flex items-center gap-1">Made with <HeartHandshake size={14} className="text-amber-400" /> for those who need it most.</p>
        </div>
      </div>
    </footer>
  );
}

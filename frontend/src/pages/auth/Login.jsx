import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export default function Login() {
  const { login } = useAuth(); const nav = useNavigate();
  const [email,setEmail]=useState(''); const [password,setPassword]=useState(''); const [err,setErr]=useState(''); const [busy,setBusy]=useState(false);
  const submit = async (e)=>{ e.preventDefault(); setErr(''); setBusy(true); try { const result=await login(email,password); if (result?.needsVerification) { setErr('Please verify your email before signing in.'); return; } const user=result; nav(user.role==='ADMIN'?'/admin':user.role==='NGO'?'/ngo':user.role==='VOLUNTEER'?'/volunteer':'/citizen'); } catch(e){ setErr(e.message); } finally{ setBusy(false);} };
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-white/5 bg-slate-950/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4">
          <Link to="/" className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-full bg-amber-400 shadow-[0_0_18px_rgba(251,191,36,0.9)]" />
            <span className="text-xl font-bold tracking-tight">Warmth<span className="text-amber-400">OS</span></span>
          </Link>
          <nav className="hidden sm:flex items-center gap-8 text-sm text-slate-300">
            <Link className="hover:text-amber-300 transition" to="/">Home</Link>
            <Link className="hover:text-amber-300 transition" to="/about">About</Link>
          </nav>
          <div className="flex items-center gap-3">
            <Link to="/login" className="text-sm text-amber-300 font-medium">Sign in</Link>
            <Link to="/register" className="btn-primary">Get Started</Link>
          </div>
        </div>
      </header>

      <div className="px-4 py-10">
        <div className="mx-auto max-w-5xl grid md:grid-cols-2 gap-8 items-center">
          <div className="hidden md:block relative rounded-3xl overflow-hidden min-h-[520px] border border-slate-800">
            <img src="https://images.unsplash.com/photo-1593113598332-cd288d649433?auto=format&fit=crop&w=1200&q=80" alt="Community sharing food" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-slate-950/10" />
            <div className="absolute bottom-0 p-8">
              <p className="inline-flex items-center gap-2 mb-6">
                <span className="inline-block h-3 w-3 rounded-full bg-amber-400" />
                <span className="text-xl font-bold">Warmth<span className="text-amber-400">OS</span></span>
              </p>
              <h2 className="text-3xl font-bold">Welcome back.</h2>
              <p className="mt-2 text-slate-300 max-w-sm">Sign in to coordinate relief, respond to requests, and keep the warmth reaching those who need it.</p>
            </div>
          </div>
          <div className="card max-w-md w-full mx-auto">
            <h1 className="text-2xl font-bold">Sign in to WarmthOS</h1>
            <p className="mt-1 text-sm text-slate-400">Coordinate winter relief with clarity and care.</p>
            <form className="mt-6 space-y-4" onSubmit={submit}>
              <div><label className="label">Email</label><input className="input" value={email} onChange={e=>setEmail(e.target.value)} type="email" required /></div>
              <div><label className="label">Password</label><input className="input" value={password} onChange={e=>setPassword(e.target.value)} type="password" required /></div>
              {err && <p className="text-sm text-rose-400">{err}</p>}
              <button className="btn-primary w-full" disabled={busy}>{busy?'Signing in...':'Sign in'}</button>
            </form>
            <p className="mt-4 text-sm text-slate-400">No account? <Link className="text-amber-300 underline" to="/register">Register</Link></p>
          </div>
        </div>
      </div>
    </div>
  );
}

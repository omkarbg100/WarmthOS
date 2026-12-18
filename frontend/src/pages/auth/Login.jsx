import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { demoAccounts, roleHomePath } from '../../config/demo';
import PublicNav from '../../components/PublicNav';

export default function Login() {
  const { login } = useAuth(); const nav = useNavigate();
  const [email,setEmail]=useState(''); const [password,setPassword]=useState(''); const [err,setErr]=useState(''); const [busy,setBusy]=useState(false);
  const [demoBusy,setDemoBusy]=useState('');
  const submit = async (e)=>{ e.preventDefault(); setErr(''); setBusy(true); try { const user=await login(email,password); nav(roleHomePath(user.role)); } catch(e){ setErr(e.message); } finally{ setBusy(false);} };
  const demoLogin = async (account)=>{
    setErr(''); setBusy(true); setDemoBusy(account.role);
    try { const user=await login(account.email, account.password); nav(roleHomePath(user.role)); }
    catch(e){ setErr(e.message || `${account.label} demo login failed`); }
    finally { setBusy(false); setDemoBusy(''); }
  };
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <PublicNav />

      <div className="px-4 pt-28 pb-10">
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
            {demoAccounts.length > 0 && (
              <div className="mt-6 border-t border-slate-800 pt-4">
                <p className="text-sm font-medium text-slate-300">Demo access</p>
                <p className="mt-1 text-xs text-slate-500">Sign in with a configured demo account for each role.</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {demoAccounts.map((account) => (
                    <button
                      key={account.role}
                      type="button"
                      className="btn-secondary"
                      disabled={busy}
                      onClick={() => demoLogin(account)}
                    >
                      {demoBusy === account.role ? 'Signing in...' : `${account.label} demo`}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <p className="mt-4 text-sm text-slate-400">No account? <Link className="text-amber-300 underline" to="/register">Register</Link></p>
          </div>
        </div>
      </div>
    </div>
  );
}

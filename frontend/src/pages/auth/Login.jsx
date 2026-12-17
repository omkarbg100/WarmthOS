import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export default function Login() {
  const { login } = useAuth(); const nav = useNavigate();
  const [email,setEmail]=useState(''); const [password,setPassword]=useState(''); const [err,setErr]=useState(''); const [busy,setBusy]=useState(false);
  const submit = async (e)=>{ e.preventDefault(); setErr(''); setBusy(true); try { const result=await login(email,password); if (result?.needsVerification) { setErr('Please verify your email before signing in.'); return; } const user=result; nav(user.role==='ADMIN'?'/admin':user.role==='NGO'?'/ngo':user.role==='VOLUNTEER'?'/volunteer':'/citizen'); } catch(e){ setErr(e.message); } finally{ setBusy(false);} };
  return (
    <div className="mx-auto mt-16 max-w-md card">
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
  );
}

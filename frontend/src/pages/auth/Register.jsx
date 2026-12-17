import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export default function Register() {
  const { register } = useAuth(); const nav = useNavigate();
  const [form,setForm]=useState({name:'',email:'',password:'',role:'CITIZEN',region:'Delhi'});
  const [err,setErr]=useState(''); const [busy,setBusy]=useState(false);
  const set=(k)=>(e)=>setForm({...form,[k]:e.target.value});
  const submit=async(e)=>{ e.preventDefault(); setErr(''); setBusy(true); try { await register(form); nav('/login'); } catch(e){ setErr(e.message);} finally{setBusy(false);} };
  return (
    <div className="mx-auto mt-10 max-w-lg card">
      <h1 className="text-2xl font-bold">Create account</h1>
      <form className="mt-6 grid gap-4" onSubmit={submit}>
        <div><label className="label">Full name</label><input className="input" value={form.name} onChange={set('name')} required /></div>
        <div><label className="label">Email</label><input className="input" type="email" value={form.email} onChange={set('email')} required /></div>
        <div><label className="label">Password</label><input className="input" type="password" value={form.password} onChange={set('password')} minLength={8} required /></div>
        <div className="grid grid-cols-2 gap-4">
          <div><label className="label">Role</label><select className="input" value={form.role} onChange={set('role')}>
            <option>CITIZEN</option><option>NGO</option><option>VOLUNTEER</option><option>ADMIN</option>
          </select></div>
          <div><label className="label">Region</label><input className="input" value={form.region} onChange={set('region')} /></div>
        </div>
        {err && <p className="text-sm text-rose-400">{err}</p>}
        <button className="btn-primary" disabled={busy}>{busy?'Creating...':'Create account'}</button>
      </form>
      <p className="mt-4 text-sm text-slate-400">Already have an account? <Link className="text-amber-300 underline" to="/login">Sign in</Link></p>
    </div>
  );
}

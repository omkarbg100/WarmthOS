import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import PublicNav from '../../components/PublicNav';

export default function Register() {
  const { register } = useAuth(); const nav = useNavigate();
  const [form,setForm]=useState({name:'',email:'',password:'',role:'CITIZEN',region:'Delhi'});
  const [err,setErr]=useState(''); const [busy,setBusy]=useState(false);
  const set=(k)=>(e)=>setForm({...form,[k]:e.target.value});

  const submit=async(e)=>{
    e.preventDefault(); setErr(''); setBusy(true);
    try { await register(form); nav('/login'); } catch(e){ setErr(e.message);} finally{setBusy(false);}
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <PublicNav />

      <div className="px-4 pt-28 pb-10">
        <div className="mx-auto max-w-5xl grid md:grid-cols-2 gap-8 items-center">
          <div className="hidden md:block relative rounded-3xl overflow-hidden min-h-[620px] border border-slate-800">
            <img src="https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=1200&q=80" alt="Volunteers helping community" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-slate-950/10" />
            <div className="absolute bottom-0 p-8">
              <p className="inline-flex items-center gap-2 mb-6">
                <span className="inline-block h-3 w-3 rounded-full bg-amber-400" />
                <span className="text-xl font-bold">Warmth<span className="text-amber-400">OS</span></span>
              </p>
              <h2 className="text-3xl font-bold">Be the reason someone sleeps warm.</h2>
              <p className="mt-2 text-slate-300 max-w-sm">Join as a citizen, volunteer, or NGO and help coordinate winter relief where it matters most.</p>
            </div>
          </div>
          <div className="card max-w-lg w-full mx-auto">
            <h1 className="text-2xl font-bold">Create account</h1>
            <p className="mt-1 text-sm text-slate-400">Join the WarmthOS community.</p>
            <form className="mt-6 grid gap-4" onSubmit={submit}>
              <div><label className="label">Full name</label><input className="input" value={form.name} onChange={set('name')} required /></div>
              <div><label className="label">Email</label><input className="input" type="email" value={form.email} onChange={set('email')} required /></div>
              <div><label className="label">Password</label><input className="input" type="password" value={form.password} onChange={set('password')} minLength={8} required /></div>
              <div className="grid grid-cols-2 gap-4">
              <div><label className="label">Role</label><select className="input" value={form.role} onChange={set('role')}>
                <option value="CITIZEN">Citizen</option>
                <option value="NGO">NGO</option>
                <option value="VOLUNTEER">Volunteer</option>
              </select></div>
                <div><label className="label">Region</label><input className="input" value={form.region} onChange={set('region')} /></div>
              </div>
              {err && <p className="text-sm text-rose-400">{err}</p>}
              <button className="btn-primary" disabled={busy}>{busy?'Creating...':'Create account'}</button>
            </form>
            <p className="mt-4 text-sm text-slate-400">Already have an account? <Link className="text-amber-300 underline" to="/login">Sign in</Link></p>
          </div>
        </div>
      </div>
    </div>
  );
}

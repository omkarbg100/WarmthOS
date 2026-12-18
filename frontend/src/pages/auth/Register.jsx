import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export default function Register() {
  const { register, confirmEmail, resendVerification } = useAuth(); const nav = useNavigate();
  const [form,setForm]=useState({name:'',email:'',password:'',role:'CITIZEN',region:'Delhi'});
  const [err,setErr]=useState(''); const [busy,setBusy]=useState(false);
  const [needsVerification,setNeedsVerification]=useState(false); const [code,setCode]=useState('');
  const set=(k)=>(e)=>setForm({...form,[k]:e.target.value});

  const submit=async(e)=>{
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const result=await register(form);
      if (result?.needsVerification) { setNeedsVerification(true); return; }
      nav('/login');
    } catch(e){ setErr(e.message);} finally{setBusy(false);}
  };

  const verify=async(e)=>{
    e.preventDefault(); setErr(''); setBusy(true);
    try { await confirmEmail(form.email, code); nav('/login'); } catch(e){ setErr(e.message);} finally{setBusy(false);}
  };

  const resend=async()=>{ setErr(''); try{ await resendVerification(form.email); } catch(e){ setErr(e.message);} };

  if (needsVerification) {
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
              <Link to="/login" className="btn-secondary">Sign in</Link>
              <Link to="/register" className="btn-primary">Get Started</Link>
            </div>
          </div>
        </header>
        <div className="px-4 py-10 flex items-center">
          <div className="mx-auto max-w-lg w-full card">
            <h1 className="text-2xl font-bold">Verify your email</h1>
            <p className="mt-1 text-sm text-slate-400">Enter the verification code sent to {form.email}.</p>
            <form className="mt-6 grid gap-4" onSubmit={verify}>
              <div><label className="label">Verification code</label><input className="input" value={code} onChange={e=>setCode(e.target.value)} required inputMode="numeric" /></div>
              {err && <p className="text-sm text-rose-400">{err}</p>}
              <button className="btn-primary" disabled={busy}>{busy?'Verifying...':'Verify email'}</button>
            </form>
            <button className="mt-4 text-sm text-amber-300 underline" type="button" onClick={resend}>Resend code</button>
          </div>
        </div>
      </div>
    );
  }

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
            <Link to="/login" className="btn-secondary">Sign in</Link>
            <Link to="/register" className="btn-primary">Get Started</Link>
          </div>
        </div>
      </header>

      <div className="px-4 py-10">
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
              <p className="mt-2 text-slate-300 max-w-sm">Join as a citizen, volunteer, NGO, or admin and help coordinate winter relief where it matters most.</p>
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
                  <option>CITIZEN</option><option>NGO</option><option>VOLUNTEER</option><option>ADMIN</option>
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

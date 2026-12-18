import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Building2, CheckCircle2, Flame, HeartHandshake, LifeBuoy, MapPin, ShieldCheck, UserRound,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { REGIONS, titleCase } from '../../utils/format';
import { roleHomePath } from '../../config/demo';

const ROLE_OPTIONS = [
  { value: 'CITIZEN', label: 'Citizen', icon: LifeBuoy, detail: 'Request assistance and track deliveries for your household.' },
  { value: 'VOLUNTEER', label: 'Volunteer', icon: HeartHandshake, detail: 'Claim approved bundles and deliver relief in your region.' },
  { value: 'NGO', label: 'NGO coordinator', icon: Building2, detail: 'Register an organization, manage stock, and approve requests.' },
];

export default function Register() {
  const { register } = useAuth();
  const nav = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'CITIZEN', region: 'Delhi' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });
  const selectedRole = ROLE_OPTIONS.find((item) => item.value === form.role);

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const result = await register(form);
      if (result?.token && result?.user) nav(roleHomePath(result.user.role), { replace: true });
      else nav('/login', { replace: true });
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="portal min-h-screen bg-canvas">
      <header className="border-b border-slate-200/80 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy text-accent"><Flame size={19} /></span>
            <span className="text-lg font-extrabold tracking-tight text-navy">Warmth<span className="text-accent">OS</span></span>
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <Link to="/" className="hidden items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-navy sm:inline-flex"><ArrowLeft size={14} /> Back to website</Link>
            <Link to="/login" className="btn-secondary btn-xs sm:px-4 sm:py-2">Sign in</Link>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_500px] lg:items-start lg:py-12">
        <section className="relative hidden overflow-hidden rounded-3xl bg-navy p-8 text-white shadow-xl lg:block xl:p-10">
          <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-accent/20 blur-3xl" />
          <div className="absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-verified/20 blur-3xl" />
          <div className="relative">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-accent">
              <ShieldCheck size={13} /> Join the coordination network
            </p>
            <h1 className="mt-6 text-3xl font-extrabold leading-tight tracking-tight xl:text-4xl">Be the reason someone sleeps warm.</h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-300">Create a citizen, volunteer, or NGO account. Each role gets a focused workspace connected to one audited relief workflow.</p>

            <div className="mt-8 space-y-3">
              {ROLE_OPTIONS.map((option) => {
                const Icon = option.icon;
                return (
                  <div key={option.value} className={`flex items-start gap-3 rounded-2xl border p-3.5 transition ${form.role === option.value ? 'border-accent/40 bg-white/[0.07]' : 'border-white/10 bg-white/[0.03]'}`}>
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${form.role === option.value ? 'bg-accent text-navy' : 'bg-white/10 text-accent'}`}><Icon size={17} /></span>
                    <div>
                      <p className="text-sm font-bold">{option.label}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{option.detail}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-7 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <p className="flex items-center gap-2 text-xs font-bold"><CheckCircle2 size={15} className="text-verified" /> Safety by default</p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">NGOs start as pending until an administrator verifies their documents. Public maps only show verified shelters. Citizen contact details are never exposed publicly.</p>
            </div>
          </div>
        </section>

        <section className="card mx-auto w-full max-w-[500px]">
          <p className="eyebrow">Create account</p>
          <h2 className="mt-1 text-2xl font-extrabold text-navy">Join the WarmthOS community</h2>
          <p className="mt-1 text-sm text-slate-500">Choose the workspace that matches how you want to help or receive support.</p>

          <form className="mt-6 grid gap-4" onSubmit={submit}>
            <div>
              <label className="label" htmlFor="register-name">Full name</label>
              <input id="register-name" className="input" value={form.name} onChange={set('name')} placeholder="Your full name" required />
            </div>
            <div>
              <label className="label" htmlFor="register-email">Email</label>
              <input id="register-email" className="input" type="email" autoComplete="email" value={form.email} onChange={set('email')} placeholder="you@example.org" required />
            </div>
            <div>
              <label className="label" htmlFor="register-password">Password</label>
              <input id="register-password" className="input" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} placeholder="At least 8 characters" minLength={8} required />
              <p className="mt-1 text-[11px] text-slate-400">Use at least 8 characters. Admin accounts cannot be self-registered.</p>
            </div>

            <div>
              <span className="label">I am joining as</span>
              <div className="grid gap-2 sm:grid-cols-3">
                {ROLE_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  const active = form.role === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setForm({ ...form, role: option.value })}
                      className={`flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition ${active ? 'border-accent bg-orange-50 ring-2 ring-accent/15' : 'border-slate-200 bg-white hover:border-slate-300'}`}
                    >
                      <Icon size={17} className={active ? 'text-accent' : 'text-slate-400'} />
                      <span className="text-xs font-bold text-navy">{option.label}</span>
                    </button>
                  );
                })}
              </div>
              {selectedRole && <p className="mt-2 text-[11px] leading-relaxed text-slate-500">{selectedRole.detail}</p>}
            </div>

            <div>
              <label className="label" htmlFor="register-region">Region</label>
              <div className="relative">
                <MapPin size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input id="register-region" className="input pl-9" list="warmthos-regions" value={form.region} onChange={set('region')} placeholder="Select or type your region" />
                <datalist id="warmthos-regions">
                  {REGIONS.map((region) => <option key={region} value={region} />)}
                </datalist>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">Used to match requests, volunteers, and nearby shelters.</p>
            </div>

            {err && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs leading-relaxed text-rose-700">{err}</div>}
            <button className="btn-primary w-full" disabled={busy}>{busy ? 'Creating account…' : `Create ${titleCase(form.role).toLowerCase() === 'ngo' ? 'NGO' : titleCase(form.role).toLowerCase()} account`}</button>
          </form>

          <p className="mt-4 text-center text-sm text-slate-500">Already have an account? <Link className="font-bold text-accent hover:underline" to="/login">Sign in</Link></p>

          <div className="mt-5 flex items-start gap-2 rounded-xl border border-slate-200 bg-canvas/60 p-3 text-[11px] leading-relaxed text-slate-500">
            <UserRound size={14} className="mt-0.5 shrink-0 text-slate-400" />
            NGO accounts can register an organization after sign-in. It stays pending verification until an administrator approves its documents.
          </div>
        </section>
      </main>
    </div>
  );
}

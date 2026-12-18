import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, CheckCircle2, Flame, HeartHandshake, Map, ShieldCheck, Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { demoAccounts, hasConfiguredDemoAccounts, roleHomePath } from '../../config/demo';

const ROLE_HINTS = {
  CITIZEN: 'Request relief and track deliveries',
  NGO: 'Coordinate stock, teams, and approvals',
  VOLUNTEER: 'Claim bundles and deliver relief',
  ADMIN: 'Supervise verification and intelligence',
};

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const user = await login(email, password);
      nav(roleHomePath(user.role), { replace: true });
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const demoLogin = async (account) => {
    if (!account.configured) {
      setErr(`Set VITE_DEMO_${account.role}_EMAIL and VITE_DEMO_${account.role}_PASSWORD in .env, then rebuild the frontend.`);
      return;
    }
    setErr('');
    setBusy(true);
    setDemoBusy(account.role);
    try {
      const user = await login(account.email, account.password);
      nav(roleHomePath(user.role), { replace: true });
    } catch (e) {
      setErr(e.message || `${account.label} demo login failed`);
    } finally {
      setBusy(false);
      setDemoBusy('');
    }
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
            <Link to="/register" className="btn-secondary btn-xs sm:px-4 sm:py-2">Create account</Link>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_460px] lg:items-center lg:py-14">
        <section className="relative hidden overflow-hidden rounded-3xl bg-navy p-8 text-white shadow-xl lg:block xl:p-10">
          <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-accent/20 blur-3xl" />
          <div className="absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-verified/20 blur-3xl" />
          <div className="relative">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-accent">
              <Sparkles size={13} /> Human-approved relief coordination
            </p>
            <h1 className="mt-6 text-3xl font-extrabold leading-tight tracking-tight xl:text-4xl">Welcome back.<br />Keep warmth moving where it matters.</h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-300">One workspace per role, a shared live relief map, and a single audited workflow from request to delivery.</p>

            <div className="mt-8 space-y-4">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-accent"><Sparkles size={17} /></span>
                <div><p className="text-sm font-bold">AI advises, people decide</p><p className="mt-0.5 text-xs leading-relaxed text-slate-400">Priority scores and NGO suggestions support review. Every dispatch is approved by an authorized human.</p></div>
              </div>
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-accent"><Map size={17} /></span>
                <div><p className="text-sm font-bold">Shared live relief map</p><p className="mt-0.5 text-xs leading-relaxed text-slate-400">Shelters, requests, volunteers, stock gaps, and delivery routes stay visible across roles.</p></div>
              </div>
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-accent"><ShieldCheck size={17} /></span>
                <div><p className="text-sm font-bold">Accountable by design</p><p className="mt-0.5 text-xs leading-relaxed text-slate-400">Role-scoped access, verified organizations, and an audit trail for every decision.</p></div>
              </div>
            </div>

            <div className="mt-9 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5">
                <HeartHandshake size={17} className="text-accent" />
                <p className="mt-2 text-xs font-bold">Citizens & volunteers</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">Request support, track status, claim bundles, and prove delivery.</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5">
                <CheckCircle2 size={17} className="text-verified" />
                <p className="mt-2 text-xs font-bold">NGOs & admins</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">Review requests, manage inventory, verify partners, and monitor the network.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-[460px] space-y-4">
          <div className="card">
            <p className="eyebrow">Sign in</p>
            <h2 className="mt-1 text-2xl font-extrabold text-navy">Sign in to WarmthOS</h2>
            <p className="mt-1 text-sm text-slate-500">Use your account email and password, or pick a configured demo role below.</p>
            <form className="mt-6 space-y-4" onSubmit={submit}>
              <div>
                <label className="label" htmlFor="login-email">Email</label>
                <input id="login-email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" placeholder="you@example.org" required />
              </div>
              <div>
                <label className="label" htmlFor="login-password">Password</label>
                <input id="login-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="current-password" placeholder="••••••••" required />
              </div>
              {err && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs leading-relaxed text-rose-700">{err}</div>}
              <button className="btn-primary w-full" disabled={busy}>{busy && !demoBusy ? 'Signing in…' : 'Sign in'}</button>
            </form>
            <p className="mt-4 text-center text-sm text-slate-500">New to WarmthOS? <Link className="font-bold text-accent hover:underline" to="/register">Create an account</Link></p>
          </div>

          <div className="rounded-2xl border border-orange-200 bg-orange-50/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-extrabold text-navy">Demo login</p>
              <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">.env powered</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">Choose a role to sign in with the demo email and password configured in <code className="rounded bg-white/70 px-1 font-mono">.env</code>.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {demoAccounts.map((account) => (
                <button
                  key={account.role}
                  type="button"
                  className="flex flex-col items-start rounded-xl border border-orange-200 bg-white px-3 py-2.5 text-left transition hover:border-accent hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-55"
                  disabled={busy || !account.configured}
                  title={account.configured ? '' : `Set VITE_DEMO_${account.role}_EMAIL and VITE_DEMO_${account.role}_PASSWORD in .env`}
                  onClick={() => demoLogin(account)}
                >
                  <span className="text-xs font-bold text-navy">{demoBusy === account.role ? 'Signing in…' : `Demo ${account.label}`}</span>
                  <span className="mt-0.5 text-[10px] leading-snug text-slate-500">{account.configured ? ROLE_HINTS[account.role] : 'Not configured in .env'}</span>
                </button>
              ))}
            </div>
            {!hasConfiguredDemoAccounts && (
              <p className="mt-2 text-xs text-slate-500">Add <span className="font-mono">VITE_DEMO_*_EMAIL</span> and <span className="font-mono">VITE_DEMO_*_PASSWORD</span> to <span className="font-mono">.env</span>, then rebuild the frontend.</p>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

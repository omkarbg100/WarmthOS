import { Link } from 'react-router-dom';
import {
  ArrowRight, Building2, CheckCircle2, ClipboardList, HandCoins, HeartHandshake,
  LifeBuoy, Package, ShieldCheck, Sparkles, Truck, Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import PublicNav from '../components/PublicNav';
import PublicFooter from '../components/PublicFooter';
import StatCard from '../components/portal/StatCard';
import StatusBadge from '../components/portal/StatusBadge';
import LifecycleSteps from '../components/portal/LifecycleSteps';

const avatars = [
  'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?auto=format&fit=crop&w=80&q=70',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=80&q=70',
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=80&q=70',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=80&q=70',
];

const stats = [
  { value: '12,000+', label: 'Lives touched', hint: 'People connected to warm relief through coordinated drives.', icon: HeartHandshake, tone: 'accent' },
  { value: '85+', label: 'Relief drives', hint: 'Completed and active drives across partner regions.', icon: Truck, tone: 'info' },
  { value: '320+', label: 'Volunteers', hint: 'Field volunteers ready to move relief where it is needed.', icon: Users, tone: 'success' },
  { value: '40+', label: 'NGO partners', hint: 'Verified organizations coordinating relief together.', icon: Building2, tone: 'indigo' },
];

const explore = [
  { to: '/about', icon: Sparkles, title: 'About WarmthOS', desc: 'Our mission, values, and the people behind the platform.', tone: 'bg-orange-50 text-orange-600', img: 'https://images.unsplash.com/photo-1469571486292-0ba58a3f068b?auto=format&fit=crop&w=900&q=80', alt: 'Volunteers supporting people in need' },
  { to: '/work', icon: ClipboardList, title: 'What We Do', desc: 'How a request moves from AI insight to human-approved delivery.', tone: 'bg-sky-50 text-sky-600', img: 'https://images.unsplash.com/photo-1593113598332-cd288d649433?auto=format&fit=crop&w=900&q=80', alt: 'Food parcels prepared for community support' },
  { to: '/past-drives', icon: Package, title: 'Past Drives', desc: 'Completed relief drives, verified impact, and field stories.', tone: 'bg-emerald-50 text-emerald-600', img: 'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=900&q=80', alt: 'Volunteers distributing supplies' },
  { to: '/memories', icon: HeartHandshake, title: 'Memories', desc: 'Moments of care, dignity, and community in action.', tone: 'bg-rose-50 text-rose-600', img: 'https://images.unsplash.com/photo-1532629345422-7515f3d16bb6?auto=format&fit=crop&w=900&q=80', alt: 'Hands joined in community support' },
];

const fieldMoments = [
  { img: 'https://images.unsplash.com/photo-1532629345422-7515f3d16bb6?auto=format&fit=crop&w=900&q=80', alt: 'Volunteers helping community', caption: 'Community coming together' },
  { img: 'https://images.unsplash.com/photo-1599059813005-11265ba4b4ce?auto=format&fit=crop&w=900&q=80', alt: 'Community support', caption: 'Support on the ground' },
  { img: 'https://images.unsplash.com/photo-1618477461853-cf6ed80faba5?auto=format&fit=crop&w=900&q=80', alt: 'Warm clothing donation', caption: 'Warm clothing collected with care' },
  { img: 'https://images.unsplash.com/photo-1578357078586-491adf1aa5ba?auto=format&fit=crop&w=900&q=80', alt: 'Volunteers distributing aid', caption: 'Aid reaching people in need' },
];

const steps = [
  { icon: HandCoins, title: 'Citizen requests', text: 'Share the need, region, urgency, and household details.' },
  { icon: Sparkles, title: 'AI prioritizes', text: 'A deterministic model surfaces urgency and nearby partners.' },
  { icon: ShieldCheck, title: 'People approve', text: 'An NGO coordinator or admin reviews before dispatch.' },
  { icon: Truck, title: 'Volunteer delivers', text: 'Pickup and delivery are tracked until relief arrives.' },
];

const roles = [
  { icon: LifeBuoy, title: 'Citizens', text: 'Request assistance and follow every step.', tone: 'bg-orange-50 text-orange-600' },
  { icon: Building2, title: 'NGOs', text: 'Review needs, manage stock, and coordinate volunteers.', tone: 'bg-emerald-50 text-emerald-600' },
  { icon: Truck, title: 'Volunteers', text: 'Claim open tasks and complete verified deliveries.', tone: 'bg-sky-50 text-sky-600' },
  { icon: ShieldCheck, title: 'Admins', text: 'Verify partners and oversee the whole relief network.', tone: 'bg-indigo-50 text-indigo-600' },
];

const promises = [
  'Every dispatch is reviewed by a person before it moves.',
  'Verified NGO partners and auditable delivery records.',
  'Private request locations stay off public maps.',
];

export default function Home() {
  const { user } = useAuth() || {};
  const dash = user ? ({ ADMIN: '/admin', NGO: '/ngo', VOLUNTEER: '/volunteer', CITIZEN: '/citizen' }[user.role] || '/citizen') : '/login';

  return (
    <div className="portal min-h-screen bg-canvas text-navy">
      <PublicNav light />

      <section className="relative overflow-hidden pb-6 pt-28 sm:pb-8">
        <div className="pointer-events-none absolute -left-32 top-24 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />
        <div className="pointer-events-none absolute -right-20 top-0 h-80 w-80 rounded-full bg-verified/10 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4">
          <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
            <div className="relative flex flex-col overflow-hidden rounded-3xl bg-navy p-6 text-white shadow-panel sm:p-9">
              <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-accent/20 blur-3xl" />
              <div className="pointer-events-none absolute -bottom-28 right-24 h-64 w-64 rounded-full bg-verified/20 blur-3xl" />
              <div className="relative flex flex-1 flex-col">
                <p className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-accent">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse" /> AI-powered winter relief
                </p>
                <h1 className="mt-5 max-w-2xl text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
                  No one should face
                  <span className="block text-accent">the cold alone.</span>
                </h1>
                <p className="mt-5 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
                  WarmthOS brings citizens, NGOs, volunteers, and administrators into one coordination workspace so relief moves faster, fairer, and with dignity.
                </p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <Link to={user ? dash : '/register'} className="btn-primary gap-2 px-5 py-2.5">
                    {user ? 'Open your dashboard' : 'Join the mission'} <ArrowRight size={16} />
                  </Link>
                  <Link to="/work" className="btn-secondary border-white/15 bg-white/10 text-white hover:bg-white/15">See how it works</Link>
                </div>
                <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1.5"><ShieldCheck size={14} className="text-verified" /> Verified partners</span>
                  <span className="inline-flex items-center gap-1.5"><CheckCircle2 size={14} className="text-accent" /> Human-approved dispatch</span>
                  <span className="inline-flex items-center gap-1.5"><Users size={14} className="text-sky-400" /> Community-powered</span>
                </div>
                <div className="mt-5 flex items-center gap-3">
                  <div className="flex -space-x-2.5">
                    {avatars.map((src) => (
                      <img key={src} src={src} alt="" className="h-9 w-9 rounded-full border-2 border-navy bg-white/10 object-cover" />
                    ))}
                  </div>
                  <p className="text-xs text-slate-300"><span className="font-bold text-white">320+ volunteers</span> already making a difference</p>
                </div>
                <div className="mt-auto grid grid-cols-2 gap-2 pt-8 sm:grid-cols-4">
                  {[
                    { icon: HandCoins, label: 'Citizen requests' },
                    { icon: Sparkles, label: 'AI triage' },
                    { icon: ShieldCheck, label: 'Human approval' },
                    { icon: Truck, label: 'Delivery tracking' },
                  ].map(({ icon: Icon, label }) => (
                    <div key={label} className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                      <Icon size={16} className="text-accent" />
                      <p className="mt-2 text-[11px] font-semibold leading-tight text-white">{label}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="card">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="eyebrow">How it works</p>
                    <h2 className="mt-1 text-lg font-extrabold text-navy">Relief that stays human</h2>
                  </div>
                  <StatusBadge tone="success" dot>Operational</StatusBadge>
                </div>
                <div className="mt-4 space-y-2.5">
                  {[
                    { icon: Sparkles, title: 'AI triage', text: 'Priority and nearby NGO suggestions.' },
                    { icon: ShieldCheck, title: 'Human approval', text: 'NGO coordinators and admins decide.' },
                    { icon: Truck, title: 'Tracked delivery', text: 'From pickup to doorstep with live status.' },
                  ].map(({ icon: Icon, title, text }) => (
                    <div key={title} className="flex items-center gap-3 rounded-xl border border-slate-100 bg-canvas/60 p-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-navy shadow-sm"><Icon size={16} /></span>
                      <div>
                        <p className="text-sm font-bold text-navy">{title}</p>
                        <p className="text-xs text-slate-500">{text}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 rounded-xl border border-slate-100 bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Relief lifecycle</p>
                    <StatusBadge tone="info" dot>Live tracking</StatusBadge>
                  </div>
                  <div className="mt-3"><LifecycleSteps status="IN_TRANSIT" /></div>
                </div>
              </div>

              <div className="card-flat flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-verified"><ShieldCheck size={18} /></span>
                <div>
                  <p className="text-sm font-bold text-navy">AI advises. People decide.</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">Every dispatch is reviewed by an NGO coordinator or administrator before a volunteer is assigned.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((stat) => <StatCard key={stat.label} {...stat} />)}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-6">
        <div className="card">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">From the field</p>
              <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-navy sm:text-3xl">Warmth in action.</h2>
              <p className="mt-2 text-sm text-slate-500">Real moments from drives where communities came together.</p>
            </div>
            <Link to="/memories" className="btn-ghost btn-xs font-bold">View memories <ArrowRight size={13} /></Link>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {fieldMoments.map((moment) => (
              <figure key={moment.caption} className="group overflow-hidden rounded-2xl border border-slate-200/80 bg-canvas/60 p-2">
                <div className="h-44 overflow-hidden rounded-xl">
                  <img src={moment.img} alt={moment.alt} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" />
                </div>
                <figcaption className="px-1.5 pb-1 pt-2.5 text-xs font-semibold text-navy">{moment.caption}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-6">
        <div className="grid gap-6 xl:grid-cols-[1.25fr_1fr]">
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="eyebrow">Explore WarmthOS</p>
                <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-navy sm:text-3xl">More than a platform. <span className="text-accent">A movement.</span></h2>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-500">Learn about our mission, the work we do, and the people who make coordinated relief possible.</p>
              </div>
              <Link to="/about" className="btn-ghost btn-xs font-bold">Our story <ArrowRight size={13} /></Link>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {explore.map(({ to, icon: Icon, title, desc, tone, img, alt }) => (
                <Link key={to} to={to} className="group overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-panel transition hover:border-orange-200 hover:shadow-md">
                  <div className="relative h-36 overflow-hidden">
                    <img src={img} alt={alt} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" />
                    <div className="absolute inset-0 bg-gradient-to-t from-navy/45 via-navy/0 to-transparent" />
                    <span className={`absolute left-3 top-3 flex h-9 w-9 items-center justify-center rounded-xl shadow-sm ${tone}`}><Icon size={17} /></span>
                  </div>
                  <div className="p-4">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-base font-extrabold text-navy">{title}</h3>
                      <ArrowRight size={16} className="shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-accent" />
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{desc}</p>
                  </div>
                </Link>
              ))}
            </div>

            <div className="card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="eyebrow">Request lifecycle</p>
                  <h2 className="mt-1 text-lg font-extrabold text-navy">A clear path from need to warmth</h2>
                  <p className="mt-1 text-xs text-slate-500">Every request follows the same transparent, human-approved workflow.</p>
                </div>
                <StatusBadge tone="info" dot>Live tracking</StatusBadge>
              </div>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {steps.map(({ icon: Icon, title, text }, index) => (
                  <div key={title} className="rounded-xl border border-slate-100 bg-canvas/60 p-3.5">
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-navy shadow-sm"><Icon size={15} /></span>
                      <p className="text-sm font-bold text-navy">{index + 1}. {title}</p>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-500">{text}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <aside className="space-y-4">
            <div className="card">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="eyebrow">Workspaces</p>
                  <h2 className="mt-1 text-lg font-extrabold text-navy">Built for every role</h2>
                </div>
                <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 shadow-sm">4 portals</span>
              </div>
              <div className="mt-4 space-y-2.5">
                {roles.map(({ icon: Icon, title, text, tone }) => (
                  <div key={title} className="flex items-start gap-3 rounded-xl border border-slate-100 bg-canvas/60 p-3">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone}`}><Icon size={16} /></span>
                    <div>
                      <p className="text-sm font-bold text-navy">{title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{text}</p>
                    </div>
                  </div>
                ))}
              </div>
              <Link to={user ? dash : '/register'} className="btn-primary mt-4 w-full">{user ? 'Open your workspace' : 'Choose your workspace'} <ArrowRight size={15} /></Link>
            </div>

            <div className="card">
              <h2 className="text-base font-extrabold text-navy">The WarmthOS promise</h2>
              <ul className="mt-3 space-y-3">
                {promises.map((promise) => (
                  <li key={promise} className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-600">
                    <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-verified" /> {promise}
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-6 pb-14">
        <div className="relative overflow-hidden rounded-3xl bg-navy p-6 text-white shadow-panel sm:p-9">
          <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-accent/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 right-28 h-56 w-56 rounded-full bg-verified/20 blur-3xl" />
          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent">Join the mission</p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">Bring warmth to someone’s winter.</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">Whether you need help, want to volunteer, or represent an NGO, there is a place for you in the WarmthOS network.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link to={user ? dash : '/register'} className="btn-primary gap-2 px-5 py-2.5">{user ? 'Go to dashboard' : 'Get started'} <ArrowRight size={16} /></Link>
              {!user && <Link to="/login" className="btn-secondary border-white/15 bg-white/10 text-white hover:bg-white/15">Sign in</Link>}
            </div>
          </div>
        </div>
      </section>

      <PublicFooter light />
    </div>
  );
}

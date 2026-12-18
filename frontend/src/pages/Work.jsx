import { Link } from 'react-router-dom';
import { BellRing, Sparkles, Package, Shield, ArrowRight } from 'lucide-react';
import PublicNav from '../components/PublicNav';
import PublicFooter from '../components/PublicFooter';
import PublicPageHero from '../components/PublicPageHero';
import PublicCta from '../components/PublicCta';

const work = [
  { icon: BellRing, title: 'Request Help, Fast', desc: 'Citizens raise winter-relief requests in minutes. Our system captures location, urgency, and needs so nothing gets lost.' },
  { icon: Sparkles, title: 'AI-Powered Coordination', desc: 'WarmthOS prioritizes urgent cases, classifies needs, and recommends the right resources to the right place at the right time.' },
  { icon: Package, title: 'Transparent Distribution', desc: 'From inventory to doorstep, every blanket, meal, and kit is tracked so donors and communities can trust the process.' },
  { icon: Shield, title: 'Verified & Accountable', desc: 'NGO verification, admin approvals, and audit logs keep relief efforts safe, fair, and accountable.' },
];

const steps = [
  { num: '01', title: 'A request is raised', desc: 'A citizen or volunteer submits a request for blankets, food, or winter support with location and urgency.' },
  { num: '02', title: 'Needs are understood', desc: 'Our system classifies the request and highlights priority so the most urgent cases are seen first.' },
  { num: '03', title: 'Resources are matched', desc: 'Nearby NGOs and volunteers are connected with the right inventory and assignment details.' },
  { num: '04', title: 'Warmth is delivered', desc: 'Help reaches the ground, status is tracked, and the community stays informed.' },
];

export default function Work() {
  return (
    <div className="portal min-h-screen bg-canvas text-navy">
      <PublicNav light />
      <main>
        <PublicPageHero
          eyebrow="What We Do"
          title={<>One platform. <span className="text-accent">Real impact.</span></>}
          subtitle="WarmthOS handles the full journey of winter relief, from a cry for help to a warm delivery at the door."
          image="https://images.unsplash.com/photo-1593113598332-cd288d649433?auto=format&fit=crop&w=1800&q=80"
          imageAlt="Food and supplies for community"
          imageCaption="Food and supplies moving through the relief network"
          actions={(
            <>
              <Link to="/register" className="btn-primary gap-2">Join the mission <ArrowRight size={16} /></Link>
              <Link to="/about" className="btn-secondary border-white/15 bg-white/10 text-white hover:bg-white/15">About WarmthOS</Link>
            </>
          )}
        />

        <section className="mx-auto max-w-7xl px-4 py-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {work.map((w) => (
              <div key={w.title} className="card transition hover:border-orange-200 hover:shadow-md">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-accent">
                  <w.icon size={21} />
                </div>
                <h3 className="mt-4 text-base font-extrabold text-navy">{w.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-500">{w.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-6">
          <div className="grid gap-6 lg:grid-cols-[1.05fr_1fr]">
            <div className="card">
              <p className="eyebrow">How It Works</p>
              <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-navy sm:text-3xl">From request to <span className="text-accent">relief.</span></h2>
              <div className="mt-6 space-y-3">
                {steps.map((s) => (
                  <div key={s.num} className="flex gap-4 rounded-xl border border-slate-100 bg-canvas/60 p-3.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-xs font-extrabold text-accent shadow-sm">{s.num}</div>
                    <div>
                      <h3 className="text-sm font-extrabold text-navy">{s.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500">{s.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-2 shadow-panel">
              <img
                src="https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=1200&q=80"
                alt="Volunteers distributing blankets"
                className="h-full min-h-[420px] w-full rounded-xl object-cover"
              />
              <div className="absolute bottom-5 left-5 rounded-full border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-semibold text-navy shadow-sm backdrop-blur">
                Volunteers distributing blankets
              </div>
            </div>
          </div>
        </section>

        <PublicCta
          eyebrow="Join the mission"
          title="Ready to make a difference?"
          description="Join the platform and help us coordinate warmth for those who need it most."
          primaryTo="/register"
          primaryLabel="Get started"
          secondaryTo="/"
          secondaryLabel="Back to home"
        />
      </main>
      <PublicFooter light />
    </div>
  );
}

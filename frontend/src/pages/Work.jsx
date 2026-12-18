import { Link } from 'react-router-dom';
import { BellRing, Sparkles, Package, Shield, ArrowRight } from 'lucide-react';
import PublicNav from '../components/PublicNav';
import PublicFooter from '../components/PublicFooter';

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
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <PublicNav />
      <section className="relative pt-28 pb-16 overflow-hidden">
        <div className="absolute inset-0">
          <img src="https://images.unsplash.com/photo-1593113598332-cd288d649433?auto=format&fit=crop&w=1800&q=80" alt="Food and supplies for community" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/90 to-slate-950/45" />
        </div>
        <div className="relative mx-auto max-w-7xl px-4 py-16">
          <p className="text-amber-400 font-semibold tracking-widest uppercase text-sm">What We Do</p>
          <h1 className="mt-4 text-4xl sm:text-5xl font-extrabold leading-tight max-w-3xl">One platform. <span className="text-amber-400">Real impact.</span></h1>
          <p className="mt-6 max-w-2xl text-lg text-slate-300 leading-relaxed">WarmthOS handles the full journey of winter relief, from a cry for help to a warm delivery at the door.</p>
        </div>
      </section>

      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {work.map((w) => (
            <div key={w.title} className="card hover-lift group">
              <div className="h-12 w-12 rounded-xl bg-amber-400/10 text-amber-400 flex items-center justify-center group-hover:bg-amber-400 group-hover:text-slate-950 transition">
                <w.icon size={24} />
              </div>
              <h3 className="mt-5 text-lg font-semibold">{w.title}</h3>
              <p className="mt-2 text-sm text-slate-400 leading-relaxed">{w.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="py-20 bg-slate-900/30 border-y border-slate-800/60">
        <div className="mx-auto max-w-7xl px-4 grid lg:grid-cols-2 gap-14 items-center">
          <div>
            <p className="text-amber-400 font-semibold tracking-widest uppercase text-sm">How It Works</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-bold">From request to <span className="text-amber-400">relief.</span></h2>
            <div className="mt-10 space-y-8">
              {steps.map((s) => (
                <div key={s.num} className="flex gap-5">
                  <div className="text-amber-400 font-bold text-lg w-10 flex-shrink-0">{s.num}</div>
                  <div>
                    <h3 className="font-semibold text-lg">{s.title}</h3>
                    <p className="mt-1 text-slate-400 text-sm leading-relaxed">{s.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="relative">
            <div className="absolute -inset-4 rounded-3xl bg-amber-400/10 blur-2xl" />
            <img src="https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=1200&q=80" alt="Volunteers distributing blankets" className="relative rounded-3xl object-cover w-full h-[480px] shadow-2xl" />
          </div>
        </div>
      </section>

      <section className="py-16">
        <div className="mx-auto max-w-7xl px-4">
          <div className="rounded-3xl border border-amber-400/20 bg-gradient-to-r from-amber-500/15 via-slate-900 to-slate-900 p-10 md:p-14 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
            <div>
              <h2 className="text-3xl font-bold">Ready to make a difference?</h2>
              <p className="mt-3 text-slate-300 max-w-xl">Join the platform and help us coordinate warmth for those who need it most.</p>
            </div>
            <Link to="/register" className="btn-primary px-6 py-3 text-base gap-2">Get Started <ArrowRight size={18} /></Link>
          </div>
        </div>
      </section>
      <PublicFooter />
    </div>
  );
}

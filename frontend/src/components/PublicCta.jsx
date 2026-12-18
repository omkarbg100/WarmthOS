import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

export default function PublicCta({
  eyebrow = 'Join the mission',
  title,
  description,
  primaryTo = '/register',
  primaryLabel = 'Get started',
  secondaryTo = '/login',
  secondaryLabel = 'Sign in',
}) {
  return (
    <section className="mx-auto max-w-7xl px-4 py-8 pb-14">
      <div className="relative overflow-hidden rounded-3xl bg-navy p-6 text-white shadow-panel sm:p-9">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-accent/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 right-28 h-56 w-56 rounded-full bg-verified/20 blur-3xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent">{eyebrow}</p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">{description}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to={primaryTo} className="btn-primary gap-2 px-5 py-2.5">{primaryLabel} <ArrowRight size={16} /></Link>
            {secondaryTo && <Link to={secondaryTo} className="btn-secondary border-white/15 bg-white/10 text-white hover:bg-white/15">{secondaryLabel}</Link>}
          </div>
        </div>
      </div>
    </section>
  );
}

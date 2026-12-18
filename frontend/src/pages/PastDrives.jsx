import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, Calendar } from 'lucide-react';
import PublicNav from '../components/PublicNav';
import PublicFooter from '../components/PublicFooter';
import PublicPageHero from '../components/PublicPageHero';
import PublicCta from '../components/PublicCta';

const drives = [
  { img: 'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=1200&q=80', tag: 'Delhi NCR', date: 'Jan 2025', title: 'Blanket Drive 2025', desc: 'Distributed 2,500 blankets across night shelters during the cold wave.', impact: '2,500 blankets' },
  { img: 'https://images.unsplash.com/photo-1593113598332-cd288d649433?auto=format&fit=crop&w=1200&q=80', tag: 'Lucknow', date: 'Dec 2024', title: 'Winter Meal Kitchens', desc: 'Community kitchens served hot meals to families facing harsh winter nights.', impact: '8,000+ meals' },
  { img: 'https://images.unsplash.com/photo-1469571486292-0ba58a3f068b?auto=format&fit=crop&w=1200&q=80', tag: 'Jaipur', date: 'Dec 2024', title: 'Warm Clothes Collection', desc: 'Volunteers collected, sorted, and delivered winter wear to those in need.', impact: '5,000+ items' },
  { img: 'https://images.unsplash.com/photo-1532629345422-7515f3d16bb6?auto=format&fit=crop&w=1200&q=80', tag: 'Kanpur', date: 'Nov 2024', title: 'Night Shelter Support', desc: 'Partnered with local shelters to provide bedding, food, and essentials.', impact: '1,200 people' },
  { img: 'https://images.unsplash.com/photo-1618477461853-cf6ed80faba5?auto=format&fit=crop&w=1200&q=80', tag: 'Agra', date: 'Jan 2024', title: 'Warmth Kit Distribution', desc: 'Packed and delivered kits with blankets, socks, and hygiene essentials.', impact: '3,000 kits' },
  { img: 'https://images.unsplash.com/photo-1599059813005-11265ba4b4ce?auto=format&fit=crop&w=1200&q=80', tag: 'Noida', date: 'Dec 2023', title: 'Community Care Drive', desc: 'Mobilized local volunteers to reach families in underserved neighborhoods.', impact: '900 families' },
];

export default function PastDrives() {
  return (
    <div className="portal min-h-screen bg-canvas text-navy">
      <PublicNav light />
      <main>
        <PublicPageHero
          eyebrow="Past Drives"
          title={<>Moments that <span className="text-accent">made a difference.</span></>}
          subtitle="A glimpse of the relief drives our community has carried out together across cities."
          image="https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=1800&q=80"
          imageAlt="Relief drive"
          imageCaption="Blanket distribution on a winter night"
          actions={(
            <>
              <Link to="/register" className="btn-primary gap-2">Join a drive <ArrowRight size={16} /></Link>
              <Link to="/memories" className="btn-secondary border-white/15 bg-white/10 text-white hover:bg-white/15">View memories</Link>
            </>
          )}
        />

        <section className="mx-auto max-w-7xl px-4 py-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">Completed drives</p>
              <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-navy sm:text-3xl">Relief drives across cities.</h2>
              <p className="mt-2 text-sm text-slate-500">Verified outcomes from drives powered by volunteers, NGOs, and local communities.</p>
            </div>
            <span className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-600 shadow-sm">{drives.length} drives</span>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {drives.map((d) => (
              <article key={d.title} className="group rounded-2xl border border-slate-200/80 bg-white p-2 shadow-panel transition hover:shadow-md">
                <div className="relative h-52 overflow-hidden rounded-xl">
                  <img src={d.img} alt={d.title} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" />
                  <span className="absolute left-3 top-3 rounded-full border border-white/20 bg-navy/80 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm backdrop-blur">{d.impact}</span>
                </div>
                <div className="p-3 pt-4">
                  <div className="flex items-center gap-4 text-[11px] font-medium text-slate-500">
                    <span className="inline-flex items-center gap-1"><MapPin size={13} className="text-accent" />{d.tag}</span>
                    <span className="inline-flex items-center gap-1"><Calendar size={13} className="text-accent" />{d.date}</span>
                  </div>
                  <h3 className="mt-2 text-base font-extrabold text-navy">{d.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{d.desc}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <PublicCta
          eyebrow="Join the mission"
          title="Want to be part of the next drive?"
          description="Volunteer, partner, or help us coordinate the next relief effort."
          primaryTo="/register"
          primaryLabel="Join us"
          secondaryTo="/memories"
          secondaryLabel="View memories"
        />
      </main>
      <PublicFooter light />
    </div>
  );
}

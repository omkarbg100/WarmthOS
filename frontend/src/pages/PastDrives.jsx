import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, Calendar } from 'lucide-react';
import PublicNav from '../components/PublicNav';
import PublicFooter from '../components/PublicFooter';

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
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <PublicNav />
      <section className="relative pt-28 pb-16 overflow-hidden">
        <div className="absolute inset-0">
          <img src="https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=1800&q=80" alt="Relief drive" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/90 to-slate-950/45" />
        </div>
        <div className="relative mx-auto max-w-7xl px-4 py-16">
          <p className="text-amber-400 font-semibold tracking-widest uppercase text-sm">Past Drives</p>
          <h1 className="mt-4 text-4xl sm:text-5xl font-extrabold leading-tight max-w-3xl">Moments that <span className="text-amber-400">made a difference.</span></h1>
          <p className="mt-6 max-w-2xl text-lg text-slate-300 leading-relaxed">A glimpse of the relief drives our community has carried out together across cities.</p>
        </div>
      </section>

      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4 grid md:grid-cols-2 lg:grid-cols-3 gap-8">
          {drives.map((d) => (
            <article key={d.title} className="group rounded-2xl overflow-hidden border border-slate-800 bg-slate-900/60 hover-lift">
              <div className="relative h-60 overflow-hidden">
                <img src={d.img} alt={d.title} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" />
                <div className="absolute top-4 left-4 rounded-full bg-slate-950/70 backdrop-blur px-3 py-1 text-xs text-amber-200 border border-white/10">{d.impact}</div>
              </div>
              <div className="p-6">
                <div className="flex items-center gap-4 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1"><MapPin size={13} className="text-amber-400" />{d.tag}</span>
                  <span className="inline-flex items-center gap-1"><Calendar size={13} className="text-amber-400" />{d.date}</span>
                </div>
                <h3 className="mt-3 text-xl font-semibold">{d.title}</h3>
                <p className="mt-2 text-sm text-slate-400 leading-relaxed">{d.desc}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="py-16">
        <div className="mx-auto max-w-7xl px-4">
          <div className="rounded-3xl border border-amber-400/20 bg-gradient-to-r from-amber-500/15 via-slate-900 to-slate-900 p-10 md:p-14 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
            <div>
              <h2 className="text-3xl font-bold">Want to be part of the next drive?</h2>
              <p className="mt-3 text-slate-300 max-w-xl">Volunteer, partner, or help us coordinate the next relief effort.</p>
            </div>
            <Link to="/register" className="btn-primary px-6 py-3 text-base gap-2">Join Us <ArrowRight size={18} /></Link>
          </div>
        </div>
      </section>
      <PublicFooter />
    </div>
  );
}

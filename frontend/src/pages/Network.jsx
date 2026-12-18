import { HandHeart } from 'lucide-react';
import PublicNav from '../components/PublicNav';
import PublicFooter from '../components/PublicFooter';

const partners = [
  { name: 'HopeHands Foundation', type: 'NGO Partner', focus: 'Blanket & shelter support', img: 'https://images.unsplash.com/photo-1559027615-cd4628902d4a?auto=format&fit=crop&w=1200&q=80' },
  { name: 'Seva Collective', type: 'Community Group', focus: 'Local volunteer mobilization', img: 'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1200&q=80' },
  { name: 'NorthStar Relief', type: 'NGO Partner', focus: 'Food & essentials distribution', img: 'https://images.unsplash.com/photo-1593113598332-cd288d649433?auto=format&fit=crop&w=1200&q=80' },
  { name: 'City Care Volunteers', type: 'Volunteer Network', focus: 'On-ground delivery', img: 'https://images.unsplash.com/photo-1558008258-3256797b43f3?auto=format&fit=crop&w=1200&q=80' },
  { name: 'WarmMeal Initiative', type: 'Community Group', focus: 'Community kitchens', img: 'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=1200&q=80' },
  { name: 'Blanket of Care', type: 'NGO Partner', focus: 'Winter clothing drives', img: 'https://images.unsplash.com/photo-1532629345422-7515f3d16bb6?auto=format&fit=crop&w=1200&q=80' },
  { name: 'Sahyog Trust', type: 'NGO Partner', focus: 'Family relief support', img: 'https://images.unsplash.com/photo-1469571486292-0ba58a3f068b?auto=format&fit=crop&w=1200&q=80' },
  { name: 'Aasra Community', type: 'Community Group', focus: 'Night outreach', img: 'https://images.unsplash.com/photo-1531206715517-5c0ba140b2b8?auto=format&fit=crop&w=1200&q=80' },
  { name: 'CareBridge NGO', type: 'NGO Partner', focus: 'Medical & warmth kits', img: 'https://images.unsplash.com/photo-1578357078586-491adf1aa5ba?auto=format&fit=crop&w=1200&q=80' },
  { name: 'Kindness Circle', type: 'Volunteer Network', focus: 'Collection & sorting', img: 'https://images.unsplash.com/photo-1526976668912-1a811878dd37?auto=format&fit=crop&w=1200&q=80' },
  { name: 'Helping Hands United', type: 'NGO Partner', focus: 'Emergency winter response', img: 'https://images.unsplash.com/photo-1599059813005-11265ba4b4ce?auto=format&fit=crop&w=1200&q=80' },
  { name: 'ReliefReach', type: 'NGO Partner', focus: 'Last-mile coordination', img: 'https://images.unsplash.com/photo-1517486808906-6ca8b3f04846?auto=format&fit=crop&w=1200&q=80' },
];

export default function Network() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <PublicNav />
      <section className="relative pt-28 pb-16 overflow-hidden">
        <div className="absolute inset-0">
          <img src="https://images.unsplash.com/photo-1559027615-cd4628902d4a?auto=format&fit=crop&w=1800&q=80" alt="Community partners together" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/90 to-slate-950/45" />
        </div>
        <div className="relative mx-auto max-w-7xl px-4 py-16">
          <p className="text-amber-400 font-semibold tracking-widest uppercase text-sm">Our Network</p>
          <h1 className="mt-4 text-4xl sm:text-5xl font-extrabold leading-tight max-w-3xl">NGOs & organizations <span className="text-amber-400">with us.</span></h1>
          <p className="mt-6 max-w-2xl text-lg text-slate-300 leading-relaxed">Proud to work alongside dedicated organizations and community groups bringing warmth to people in need.</p>
        </div>
      </section>

      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4 grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {partners.map((p) => (
            <article key={p.name} className="group rounded-2xl overflow-hidden border border-slate-800 bg-slate-900/60 hover-lift">
              <div className="relative h-44 overflow-hidden">
                <img src={p.img} alt={p.name} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />
                <span className="absolute top-3 left-3 text-[11px] uppercase tracking-wider text-amber-100 bg-slate-950/60 backdrop-blur px-2.5 py-1 rounded-full border border-white/10">{p.type}</span>
              </div>
              <div className="p-5">
                <h3 className="text-lg font-semibold text-slate-100">{p.name}</h3>
                <p className="mt-2 text-sm text-slate-400">{p.focus}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="py-16">
        <div className="mx-auto max-w-7xl px-4">
          <div className="rounded-3xl border border-amber-400/20 bg-gradient-to-r from-amber-500/15 via-slate-900 to-slate-900 p-10 md:p-14 text-center">
            <HandHeart className="mx-auto text-amber-400 mb-4" size={36} />
            <h2 className="text-3xl font-bold">Become a partner organization</h2>
            <p className="mt-3 text-slate-300 max-w-xl mx-auto">If your NGO or community group wants to coordinate winter relief with us, we&apos;d love to have you in the network.</p>
          </div>
        </div>
      </section>
      <PublicFooter />
    </div>
  );
}

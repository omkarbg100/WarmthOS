import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import PublicNav from '../components/PublicNav';
import PublicFooter from '../components/PublicFooter';
import PublicPageHero from '../components/PublicPageHero';
import PublicCta from '../components/PublicCta';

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
    <div className="portal min-h-screen bg-canvas text-navy">
      <PublicNav light />
      <main>
        <PublicPageHero
          eyebrow="Our Network"
          title={<>NGOs &amp; organizations <span className="text-accent">with us.</span></>}
          subtitle="Proud to work alongside dedicated organizations and community groups bringing warmth to people in need."
          image="https://images.unsplash.com/photo-1559027615-cd4628902d4a?auto=format&fit=crop&w=1800&q=80"
          imageAlt="Community partners together"
          imageCaption="Community partners working together"
          actions={(
            <>
              <Link to="/register" className="btn-primary gap-2">Become a partner <ArrowRight size={16} /></Link>
              <Link to="/about" className="btn-secondary border-white/15 bg-white/10 text-white hover:bg-white/15">About WarmthOS</Link>
            </>
          )}
        />

        <section className="mx-auto max-w-7xl px-4 py-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">Partner organizations</p>
              <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-navy sm:text-3xl">Organizations bringing warmth to the ground.</h2>
              <p className="mt-2 text-sm text-slate-500">NGOs, community groups, and volunteer networks coordinating relief together.</p>
            </div>
            <span className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-600 shadow-sm">{partners.length} partners</span>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {partners.map((p) => (
              <article key={p.name} className="group rounded-2xl border border-slate-200/80 bg-white p-2 shadow-panel transition hover:shadow-md">
                <div className="relative h-44 overflow-hidden rounded-xl">
                  <img src={p.img} alt={p.name} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" />
                  <span className="absolute left-3 top-3 rounded-full border border-white/20 bg-navy/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur">{p.type}</span>
                </div>
                <div className="p-3 pt-4">
                  <h3 className="text-base font-extrabold text-navy">{p.name}</h3>
                  <p className="mt-1.5 text-xs text-slate-500">{p.focus}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <PublicCta
          eyebrow="Partner with us"
          title="Become a partner organization"
          description="If your NGO or community group wants to coordinate winter relief with us, we'd love to have you in the network."
          primaryTo="/register"
          primaryLabel="Get started"
          secondaryTo="/about"
          secondaryLabel="Learn about us"
        />
      </main>
      <PublicFooter light />
    </div>
  );
}

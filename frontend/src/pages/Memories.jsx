import { HandHeart } from 'lucide-react';
import PublicNav from '../components/PublicNav';
import PublicFooter from '../components/PublicFooter';
import PublicCta from '../components/PublicCta';

const memories = [
  { src: 'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=900&q=80', alt: 'Volunteers distributing supplies' },
  { src: 'https://images.unsplash.com/photo-1593113598332-cd288d649433?auto=format&fit=crop&w=900&q=80', alt: 'Food parcels for families' },
  { src: 'https://images.unsplash.com/photo-1532629345422-7515f3d16bb6?auto=format&fit=crop&w=900&q=80', alt: 'Hands joined in support' },
  { src: 'https://images.unsplash.com/photo-1469571486292-0ba58a3f068b?auto=format&fit=crop&w=900&q=80', alt: 'Community volunteers helping' },
  { src: 'https://images.unsplash.com/photo-1599059813005-11265ba4b4ce?auto=format&fit=crop&w=900&q=80', alt: 'Volunteers smiling together' },
  { src: 'https://images.unsplash.com/photo-1618477461853-cf6ed80faba5?auto=format&fit=crop&w=900&q=80', alt: 'Warm clothes donation' },
  { src: 'https://images.unsplash.com/photo-1578357078586-491adf1aa5ba?auto=format&fit=crop&w=900&q=80', alt: 'Volunteers giving aid' },
  { src: 'https://images.unsplash.com/photo-1509099836639-18ba1795216d?auto=format&fit=crop&w=900&q=80', alt: 'Person receiving help with dignity' },
  { src: 'https://images.unsplash.com/photo-1541802645635-11f2286a7482?auto=format&fit=crop&w=900&q=80', alt: 'Children smiling' },
  { src: 'https://images.unsplash.com/photo-1529390079861-591de354faf5?auto=format&fit=crop&w=900&q=80', alt: 'Classroom community support' },
  { src: 'https://images.unsplash.com/photo-1517486808906-6ca8b3f04846?auto=format&fit=crop&w=900&q=80', alt: 'Team planning relief work' },
  { src: 'https://images.unsplash.com/photo-1559027615-cd4628902d4a?auto=format&fit=crop&w=900&q=80', alt: 'Community group together' },
  { src: 'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=900&q=80', alt: 'Friends volunteering' },
  { src: 'https://images.unsplash.com/photo-1531206715517-5c0ba140b2b8?auto=format&fit=crop&w=900&q=80', alt: 'People united for a cause' },
  { src: 'https://images.unsplash.com/photo-1558008258-3256797b43f3?auto=format&fit=crop&w=900&q=80', alt: 'Volunteer team outdoors' },
  { src: 'https://images.unsplash.com/photo-1472653431158-6364773b2a56?auto=format&fit=crop&w=900&q=80', alt: 'Care packages ready to deliver' },
  { src: 'https://images.unsplash.com/photo-1526976668912-1a811878dd37?auto=format&fit=crop&w=900&q=80', alt: 'Community gathering' },
  { src: 'https://images.unsplash.com/photo-1497486751825-1233686d5d80?auto=format&fit=crop&w=900&q=80', alt: 'Happy children' },
];

const organizations = [
  'HopeHands Foundation', 'Seva Collective', 'NorthStar Relief', 'City Care Volunteers',
  'WarmMeal Initiative', 'Blanket of Care', 'Sahyog Trust', 'Aasra Community',
  'CareBridge NGO', 'Kindness Circle', 'Helping Hands United', 'ReliefReach',
];

export default function Memories() {
  return (
    <div className="portal min-h-screen overflow-x-hidden bg-canvas text-navy">
      <PublicNav light />
      <main>
        <section className="mx-auto max-w-7xl px-4 pb-6 pt-28 text-center">
          <p className="eyebrow">Memories</p>
          <h1 className="mt-2 text-3xl font-extrabold leading-tight tracking-tight text-navy sm:text-4xl lg:text-5xl">Moments we&apos;ll <span className="text-accent">never forget.</span></h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-slate-500 sm:text-base">Faces, hands, and hearts behind every winter relief drive, captured in moments of care.</p>
        </section>

        <section className="space-y-5 pb-8">
          <div className="marquee">
            <div className="marquee-track">
              {[...memories, ...memories].map((m, i) => (
                <div key={`a-${i}`} className="marquee-item w-80 rounded-2xl border border-slate-200/80 bg-white p-2 shadow-panel sm:w-96">
                  <img src={m.src} alt={m.alt} className="h-52 w-full rounded-xl object-cover sm:h-64" loading="lazy" />
                </div>
              ))}
            </div>
          </div>
          <div className="marquee">
            <div className="marquee-track marquee-reverse">
              {[...memories, ...memories].map((m, i) => (
                <div key={`b-${i}`} className="marquee-item w-80 rounded-2xl border border-slate-200/80 bg-white p-2 shadow-panel sm:w-96">
                  <img src={m.src} alt={m.alt} className="h-52 w-full rounded-xl object-cover sm:h-64" loading="lazy" />
                </div>
              ))}
            </div>
          </div>
          <div className="marquee">
            <div className="marquee-track">
              {[...memories, ...memories].map((m, i) => (
                <div key={`c-${i}`} className="marquee-item w-80 rounded-2xl border border-slate-200/80 bg-white p-2 shadow-panel sm:w-96">
                  <img src={m.src} alt={m.alt} className="h-52 w-full rounded-xl object-cover sm:h-64" loading="lazy" />
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="eyebrow">Our Partners</p>
            <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-navy sm:text-3xl">NGOs &amp; organizations <span className="text-accent">behind these moments.</span></h2>
          </div>
          <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {organizations.map((name) => (
              <div key={name} className="card text-center transition hover:border-orange-200 hover:shadow-md">
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-accent">
                  <HandHeart size={20} />
                </div>
                <p className="text-sm font-bold text-navy">{name}</p>
                <p className="mt-1 text-[11px] text-slate-500">Partner Organization</p>
              </div>
            ))}
          </div>
        </section>

        <PublicCta
          eyebrow="Join the mission"
          title="Be part of the next memory."
          description="Volunteer, partner as an NGO, or support a drive in your city."
          primaryTo="/register"
          primaryLabel="Get started"
          secondaryTo="/past-drives"
          secondaryLabel="View past drives"
        />
      </main>
      <PublicFooter light />
    </div>
  );
}

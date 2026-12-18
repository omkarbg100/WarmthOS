import { HandHeart } from 'lucide-react';
import PublicNav from '../components/PublicNav';
import PublicFooter from '../components/PublicFooter';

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
    <div className="min-h-screen bg-slate-950 text-slate-100 overflow-x-hidden">
      <PublicNav />
      <section className="pt-28 pb-10">
        <div className="mx-auto max-w-7xl px-4 py-10 text-center">
          <p className="text-amber-400 font-semibold tracking-widest uppercase text-sm">Memories</p>
          <h1 className="mt-4 text-4xl sm:text-5xl font-extrabold leading-tight">Moments we&apos;ll <span className="text-amber-400">never forget.</span></h1>
          <p className="mt-5 max-w-2xl mx-auto text-lg text-slate-300 leading-relaxed">Faces, hands, and hearts behind every winter relief drive, captured in moments of care.</p>
        </div>
      </section>

      <section className="pb-16 space-y-5">
        <div className="marquee">
          <div className="marquee-track">
            {[...memories, ...memories].map((m, i) => (
              <div key={`a-${i}`} className="marquee-item">
                <img src={m.src} alt={m.alt} className="h-56 sm:h-64 w-80 sm:w-96 object-cover rounded-2xl border border-slate-800" loading="lazy" />
              </div>
            ))}
          </div>
        </div>
        <div className="marquee">
          <div className="marquee-track marquee-reverse">
            {[...memories.slice().reverse(), ...memories.slice().reverse()].map((m, i) => (
              <div key={`b-${i}`} className="marquee-item">
                <img src={m.src} alt={m.alt} className="h-56 sm:h-64 w-80 sm:w-96 object-cover rounded-2xl border border-slate-800" loading="lazy" />
              </div>
            ))}
          </div>
        </div>
        <div className="marquee">
          <div className="marquee-track" style={{ animationDuration: '55s' }}>
            {[...memories.slice(6), ...memories.slice(0, 6), ...memories.slice(6), ...memories.slice(0, 6)].map((m, i) => (
              <div key={`c-${i}`} className="marquee-item">
                <img src={m.src} alt={m.alt} className="h-56 sm:h-64 w-80 sm:w-96 object-cover rounded-2xl border border-slate-800" loading="lazy" />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="pb-20">
        <div className="mx-auto max-w-7xl px-4">
          <div className="text-center max-w-2xl mx-auto">
            <p className="text-amber-400 font-semibold tracking-widest uppercase text-sm">Our Partners</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-bold">NGOs & organizations <span className="text-amber-400">behind these moments.</span></h2>
          </div>
          <div className="mt-10 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {organizations.map((name) => (
              <div key={name} className="rounded-2xl border border-slate-800 bg-slate-900/60 px-5 py-5 text-center hover-lift">
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-amber-400/10 text-amber-400">
                  <HandHeart size={20} />
                </div>
                <p className="font-semibold text-slate-100 text-sm">{name}</p>
                <p className="mt-1 text-xs text-slate-500">Partner Organization</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <PublicFooter />
    </div>
  );
}

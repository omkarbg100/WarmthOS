import { Link } from 'react-router-dom';
import { ArrowRight, HeartHandshake, Shield, Users, Sparkles } from 'lucide-react';
import PublicNav from '../components/PublicNav';
import PublicFooter from '../components/PublicFooter';
import PublicPageHero from '../components/PublicPageHero';
import PublicCta from '../components/PublicCta';

const gallery = [
  { src: 'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=1200&q=80', alt: 'Volunteers distributing supplies to people in need', caption: 'Blanket distribution on a winter night' },
  { src: 'https://images.unsplash.com/photo-1593113598332-cd288d649433?auto=format&fit=crop&w=1200&q=80', alt: 'Food parcels prepared for community support', caption: 'Hot meals and food kits for families' },
  { src: 'https://images.unsplash.com/photo-1532629345422-7515f3d16bb6?auto=format&fit=crop&w=1200&q=80', alt: 'Hands joined together in community support', caption: 'Community coming together to help' },
  { src: 'https://images.unsplash.com/photo-1469571486292-0ba58a3f068b?auto=format&fit=crop&w=1200&q=80', alt: 'Volunteers helping people outdoors', caption: 'Volunteers reaching people on the ground' },
  { src: 'https://images.unsplash.com/photo-1618477461853-cf6ed80faba5?auto=format&fit=crop&w=1200&q=80', alt: 'Donated clothes folded for distribution', caption: 'Warm clothes collected with care' },
  { src: 'https://images.unsplash.com/photo-1599059813005-11265ba4b4ce?auto=format&fit=crop&w=1200&q=80', alt: 'Community volunteers smiling together', caption: 'People behind every relief drive' },
];

const values = [
  { icon: HeartHandshake, title: 'Dignity First', desc: 'Every person we serve is treated with respect, privacy, and compassion. Help should feel human.' },
  { icon: Users, title: 'Community Powered', desc: 'Local volunteers, NGOs, and citizens are the heart of WarmthOS. Real change happens together.' },
  { icon: Sparkles, title: 'Technology for Good', desc: 'We use AI to prioritize urgent needs, coordinate resources, and reach people faster when it matters most.' },
  { icon: Shield, title: 'Trust & Transparency', desc: 'Verified partners, tracked distribution, and clear accountability make every effort count.' },
];

export default function About() {
  return (
    <div className="portal min-h-screen bg-canvas text-navy">
      <PublicNav light />
      <main>
        <PublicPageHero
          eyebrow="About WarmthOS"
          title={<>Built to bring <span className="text-accent">warmth</span> where it&apos;s needed most.</>}
          subtitle="WarmthOS is an AI-powered winter relief coordination platform. We connect citizens, NGOs, volunteers, and administrators so that blankets, food, and care reach people before the cold does."
          image="https://images.unsplash.com/photo-1532629345422-7515f3d16bb6?auto=format&fit=crop&w=1800&q=80"
          imageAlt="Community support"
          imageCaption="Community coming together to help"
          actions={(
            <>
              <Link to="/register" className="btn-primary gap-2">Join the mission <ArrowRight size={16} /></Link>
              <Link to="/work" className="btn-secondary border-white/15 bg-white/10 text-white hover:bg-white/15">What we do</Link>
            </>
          )}
        />

        <section className="mx-auto max-w-7xl px-4 py-6">
          <div className="grid gap-6 lg:grid-cols-[1.05fr_1fr]">
            <div className="card">
              <p className="eyebrow">Our Story</p>
              <h2 className="mt-1.5 text-2xl font-extrabold leading-tight tracking-tight text-navy sm:text-3xl">A simple idea: <span className="text-accent">no one left in the cold.</span></h2>
              <p className="mt-5 text-sm leading-relaxed text-slate-600">
                Every winter, thousands struggle without warm clothes, blankets, or a hot meal. At the same time, there are people and organizations ready to help, but help often arrives late because coordination is hard.
              </p>
              <p className="mt-4 text-sm leading-relaxed text-slate-600">
                WarmthOS was created to bridge that gap. By bringing requests, volunteers, NGOs, and resources onto one platform, we turn scattered goodwill into organized action. From a citizen raising a request to a volunteer delivering a blanket, every step is visible, trusted, and fast.
              </p>
              <p className="mt-4 text-sm leading-relaxed text-slate-600">
                Our mission is simple: make winter relief humane, transparent, and effective for everyone.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link to="/register" className="btn-primary gap-2">Join the mission <ArrowRight size={15} /></Link>
                <Link to="/" className="btn-secondary">Back to home</Link>
              </div>
            </div>
            <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-2 shadow-panel">
              <img
                src="https://images.unsplash.com/photo-1469571486292-0ba58a3f068b?auto=format&fit=crop&w=1200&q=80"
                alt="Volunteers supporting people in need"
                className="h-full min-h-[360px] w-full rounded-xl object-cover"
              />
              <div className="absolute bottom-5 left-5 rounded-full border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-semibold text-navy shadow-sm backdrop-blur">
                Volunteers reaching people on the ground
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-6">
          <div className="max-w-2xl">
            <p className="eyebrow">What We Stand For</p>
            <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-navy sm:text-3xl">Values that guide <span className="text-accent">every action.</span></h2>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {values.map((v) => (
              <div key={v.title} className="card transition hover:border-orange-200 hover:shadow-md">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-accent">
                  <v.icon size={21} />
                </div>
                <h3 className="mt-4 text-base font-extrabold text-navy">{v.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-500">{v.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="max-w-2xl">
              <p className="eyebrow">On The Ground</p>
              <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-navy sm:text-3xl">Real help. <span className="text-accent">Real moments.</span></h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-500">From blankets and warm clothes to hot meals and human care, these are the moments we work for.</p>
            </div>
            <Link to="/memories" className="btn-ghost btn-xs font-bold">More memories <ArrowRight size={13} /></Link>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {gallery.map((g) => (
              <figure key={g.src} className="group rounded-2xl border border-slate-200/80 bg-white p-2 shadow-panel transition hover:shadow-md">
                <div className="h-56 overflow-hidden rounded-xl">
                  <img src={g.src} alt={g.alt} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" />
                </div>
                <figcaption className="px-2 pb-2 pt-3 text-xs font-medium text-slate-600">{g.caption}</figcaption>
              </figure>
            ))}
          </div>
        </section>

        <PublicCta
          eyebrow="Join the mission"
          title="Help us bring warmth to more lives."
          description="Join as a volunteer, partner as an NGO, or request help for someone in need."
          primaryTo="/register"
          primaryLabel="Get started"
          secondaryTo="/work"
          secondaryLabel="See how it works"
        />
      </main>
      <PublicFooter light />
    </div>
  );
}

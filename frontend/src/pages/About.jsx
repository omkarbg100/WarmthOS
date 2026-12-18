import { Link } from 'react-router-dom';
import { ArrowRight, HeartHandshake, Shield, Users, Sparkles } from 'lucide-react';
import PublicNav from '../components/PublicNav';
import PublicFooter from '../components/PublicFooter';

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
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <PublicNav />

      <section className="relative pt-28 pb-20 overflow-hidden">
        <div className="absolute inset-0">
          <img src="https://images.unsplash.com/photo-1532629345422-7515f3d16bb6?auto=format&fit=crop&w=1800&q=80" alt="Community support" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/90 to-slate-950/50" />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-slate-950/30" />
        </div>
        <div className="relative mx-auto max-w-7xl px-4 py-16">
          <p className="text-amber-400 font-semibold tracking-widest uppercase text-sm">About WarmthOS</p>
          <h1 className="mt-4 text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-tight max-w-3xl">
            Built to bring <span className="text-amber-400">warmth</span> where it&apos;s needed most.
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-slate-300 leading-relaxed">
            WarmthOS is an AI-powered winter relief coordination platform. We connect citizens, NGOs, volunteers, and administrators so that blankets, food, and care reach people before the cold does.
          </p>
        </div>
      </section>

      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4 grid lg:grid-cols-2 gap-14 items-center">
          <div>
            <p className="text-amber-400 font-semibold tracking-widest uppercase text-sm">Our Story</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-bold leading-tight">A simple idea: <span className="text-amber-400">no one left in the cold.</span></h2>
            <p className="mt-6 text-slate-300 leading-relaxed">
              Every winter, thousands struggle without warm clothes, blankets, or a hot meal. At the same time, there are people and organizations ready to help, but help often arrives late because coordination is hard.
            </p>
            <p className="mt-4 text-slate-300 leading-relaxed">
              WarmthOS was created to bridge that gap. By bringing requests, volunteers, NGOs, and resources onto one platform, we turn scattered goodwill into organized action. From a citizen raising a request to a volunteer delivering a blanket, every step is visible, trusted, and fast.
            </p>
            <p className="mt-4 text-slate-300 leading-relaxed">
              Our mission is simple: make winter relief humane, transparent, and effective for everyone.
            </p>
            <div className="mt-8 flex gap-4">
              <Link to="/register" className="btn-primary gap-2">Join the Mission <ArrowRight size={18} /></Link>
              <Link to="/" className="btn-secondary">Back to Home</Link>
            </div>
          </div>
          <div className="relative">
            <div className="absolute -inset-4 rounded-3xl bg-amber-400/10 blur-2xl" />
            <img src="https://images.unsplash.com/photo-1469571486292-0ba58a3f068b?auto=format&fit=crop&w=1200&q=80" alt="Volunteers supporting people in need" className="relative rounded-3xl object-cover w-full h-[460px] shadow-2xl" />
          </div>
        </div>
      </section>

      <section className="py-20 bg-slate-900/30 border-y border-slate-800/60">
        <div className="mx-auto max-w-7xl px-4">
          <div className="max-w-2xl">
            <p className="text-amber-400 font-semibold tracking-widest uppercase text-sm">What We Stand For</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-bold">Values that guide <span className="text-amber-400">every action.</span></h2>
          </div>
          <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {values.map((v) => (
              <div key={v.title} className="card hover-lift">
                <div className="h-12 w-12 rounded-xl bg-amber-400/10 text-amber-400 flex items-center justify-center">
                  <v.icon size={24} />
                </div>
                <h3 className="mt-5 text-lg font-semibold">{v.title}</h3>
                <p className="mt-2 text-sm text-slate-400 leading-relaxed">{v.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4">
          <div className="max-w-2xl">
            <p className="text-amber-400 font-semibold tracking-widest uppercase text-sm">On The Ground</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-bold">Real help. <span className="text-amber-400">Real moments.</span></h2>
            <p className="mt-4 text-slate-400">From blankets and warm clothes to hot meals and human care, these are the moments we work for.</p>
          </div>
          <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {gallery.map((g) => (
              <figure key={g.src} className="group rounded-2xl overflow-hidden border border-slate-800 bg-slate-900/50 hover-lift">
                <div className="h-64 overflow-hidden">
                  <img src={g.src} alt={g.alt} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" />
                </div>
                <figcaption className="p-4 text-sm text-slate-300">{g.caption}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16">
        <div className="mx-auto max-w-7xl px-4">
          <div className="relative overflow-hidden rounded-3xl border border-amber-400/20 bg-gradient-to-r from-amber-500/15 via-slate-900 to-slate-900 p-10 md:p-14 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
            <div>
              <h2 className="text-3xl font-bold">Help us bring warmth to more lives.</h2>
              <p className="mt-3 text-slate-300 max-w-xl">Join as a volunteer, partner as an NGO, or request help for someone in need.</p>
            </div>
            <Link to="/register" className="btn-primary px-6 py-3 text-base gap-2">Get Started <ArrowRight size={18} /></Link>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}

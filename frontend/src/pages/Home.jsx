import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { HeartHandshake, Users, Package, ArrowRight, Shield, Sparkles, Quote, Menu, X, HandHeart, Truck, BellRing } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const stats = [
  { value: '12,000+', label: 'Lives Touched', icon: HeartHandshake },
  { value: '85+', label: 'Relief Drives', icon: Truck },
  { value: '320+', label: 'Volunteers', icon: Users },
  { value: '40+', label: 'NGO Partners', icon: HandHeart },
];

const work = [
  { icon: BellRing, title: 'Request Help, Fast', desc: 'Citizens raise winter-relief requests in minutes. Our system captures location, urgency, and needs so nothing gets lost.' },
  { icon: Sparkles, title: 'AI-Powered Coordination', desc: 'WarmthOS prioritizes urgent cases, classifies needs, and recommends the right resources to the right place at the right time.' },
  { icon: Package, title: 'Transparent Distribution', desc: 'From inventory to doorstep, every blanket, meal, and kit is tracked so donors and communities can trust the process.' },
  { icon: Shield, title: 'Verified & Accountable', desc: 'NGO verification, admin approvals, and audit logs keep relief efforts safe, fair, and accountable.' },
];

const drives = [
  { img: 'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=1200&q=80', tag: 'Delhi NCR', title: 'Blanket Drive 2025', desc: 'Distributed 2,500 blankets across night shelters during the cold wave.', impact: '2,500 blankets' },
  { img: 'https://images.unsplash.com/photo-1593113598332-cd288d649433?auto=format&fit=crop&w=1200&q=80', tag: 'Lucknow', title: 'Winter Meal Kitchens', desc: 'Community kitchens served hot meals to families facing harsh winter nights.', impact: '8,000+ meals' },
  { img: 'https://images.unsplash.com/photo-1469571486292-0ba58a3f068b?auto=format&fit=crop&w=1200&q=80', tag: 'Jaipur', title: 'Warm Clothes Collection', desc: 'Volunteers collected, sorted, and delivered winter wear to those in need.', impact: '5,000+ items' },
];

const testimonials = [
  { name: 'Sunita Devi', role: 'Citizen, Delhi', quote: 'When the temperature dropped, I did not know where to turn. WarmthOS connected us to a nearby NGO within hours. My children slept warm that night.', img: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&w=200&q=80' },
  { name: 'Rahul Mehta', role: 'Volunteer Coordinator', quote: 'The platform makes volunteering purposeful. I can see exactly where help is needed and track every assignment to completion.', img: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=200&q=80' },
  { name: 'Anjali Sharma', role: 'NGO Partner, HopeHands', quote: 'Inventory tracking and verified requests save us so much time. We reach more people with the same resources.', img: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=200&q=80' },
];

const members = [
  { name: 'HopeHands Foundation', type: 'NGO Partner', img: 'https://images.unsplash.com/photo-1559027615-cd4628902d4a?auto=format&fit=crop&w=800&q=80' },
  { name: 'Seva Collective', type: 'Community Group', img: 'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=800&q=80' },
  { name: 'NorthStar Relief', type: 'NGO Partner', img: 'https://images.unsplash.com/photo-1531206715517-5c0ba140b2b8?auto=format&fit=crop&w=800&q=80' },
  { name: 'City Care Volunteers', type: 'Volunteer Network', img: 'https://images.unsplash.com/photo-1558008258-3256797b43f3?auto=format&fit=crop&w=800&q=80' },
];

function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll('.reveal');
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('revealed'); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

export default function Home() {
  const { user } = useAuth() || {};
  const [open, setOpen] = useState(false);
  useReveal();
  const dash = user ? ({ ADMIN: '/admin', NGO: '/ngo', VOLUNTEER: '/volunteer', CITIZEN: '/citizen' }[user.role] || '/citizen') : '/login';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 overflow-x-hidden">
      <header className="fixed top-0 inset-x-0 z-50 border-b border-white/5 bg-slate-950/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4">
          <a href="#home" className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-full bg-amber-400 shadow-[0_0_18px_rgba(251,191,36,0.9)]" />
            <span className="text-xl font-bold tracking-tight">Warmth<span className="text-amber-400">OS</span></span>
          </a>
          <nav className="hidden md:flex items-center gap-8 text-sm text-slate-300">
            <a className="hover:text-amber-300 transition" href="#mission">Our Mission</a>
            <a className="hover:text-amber-300 transition" href="#work">What We Do</a>
            <a className="hover:text-amber-300 transition" href="#drives">Past Drives</a>
            <a className="hover:text-amber-300 transition" href="#voices">Voices</a>
            <a className="hover:text-amber-300 transition" href="#members">Our Network</a>
          </nav>
          <div className="hidden md:flex items-center gap-3">
            {user ? <Link to={dash} className="btn-primary">Go to Dashboard</Link> : <><Link to="/login" className="btn-secondary">Sign in</Link><Link to="/register" className="btn-primary">Get Started</Link></>}
          </div>
          <button className="md:hidden text-slate-200" onClick={() => setOpen(v => !v)} aria-label="Toggle menu">{open ? <X /> : <Menu />}</button>
        </div>
        {open && (
          <div className="md:hidden border-t border-slate-800 bg-slate-950 px-4 py-4 space-y-3 text-sm">
            {[['mission','Our Mission'],['work','What We Do'],['drives','Past Drives'],['voices','Voices'],['members','Our Network']].map(([id,label]) => (
              <a key={id} href={`#${id}`} onClick={() => setOpen(false)} className="block text-slate-300 hover:text-amber-300">{label}</a>
            ))}
            <div className="pt-2 flex gap-3">
              {user ? <Link to={dash} className="btn-primary w-full">Dashboard</Link> : <><Link to="/login" className="btn-secondary flex-1">Sign in</Link><Link to="/register" className="btn-primary flex-1">Get Started</Link></>}
            </div>
          </div>
        )}
      </header>

      <section id="home" className="relative min-h-[92vh] flex items-center pt-24">
        <div className="absolute inset-0">
          <img src="https://images.unsplash.com/photo-1532629345422-7515f3d16bb6?auto=format&fit=crop&w=1800&q=80" alt="Volunteers helping community" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/85 to-slate-950/30" />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-slate-950/40" />
        </div>
        <div className="relative mx-auto max-w-7xl px-4 py-20 grid lg:grid-cols-2 gap-10 items-center">
          <div>
            <p className="hero-animate inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-4 py-1.5 text-sm text-amber-200">
              <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" /> AI-powered winter relief coordination
            </p>
            <h1 className="hero-animate hero-delay-1 mt-6 text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-tight tracking-tight">
              No one should face
              <span className="block text-amber-400">the cold alone.</span>
            </h1>
            <p className="hero-animate hero-delay-2 mt-6 max-w-xl text-lg text-slate-300 leading-relaxed">
              WarmthOS connects citizens, NGOs, volunteers, and administrators on one platform to deliver winter relief faster, fairer, and with dignity.
            </p>
            <div className="hero-animate hero-delay-3 mt-8 flex flex-wrap gap-4">
              <Link to={user ? dash : '/register'} className="btn-primary px-6 py-3 text-base gap-2">
                {user ? 'Open Dashboard' : 'Join the Mission'} <ArrowRight size={18} />
              </Link>
              <a href="#mission" className="btn-secondary px-6 py-3 text-base">Learn more</a>
            </div>
            <div className="hero-animate hero-delay-4 mt-10 flex items-center gap-6 text-sm text-slate-400">
              <div className="flex -space-x-3">
                {['https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?auto=format&fit=crop&w=80&q=70','https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=80&q=70','https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=80&q=70','https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=80&q=70'].map((src,i) => (
                  <img key={i} src={src} alt="" className="h-10 w-10 rounded-full border-2 border-slate-950 object-cover" />
                ))}
              </div>
              <p><span className="text-slate-200 font-semibold">320+ volunteers</span> already making a difference</p>
            </div>
          </div>
          <div className="hero-animate hero-delay-3 hidden lg:block">
            <div className="relative">
              <div className="absolute -inset-4 rounded-3xl bg-amber-400/10 blur-2xl" />
              <div className="relative grid grid-cols-2 gap-4">
                <img src="https://images.unsplash.com/photo-1599059813005-11265ba4b4ce?auto=format&fit=crop&w=800&q=80" alt="Community support" className="rounded-2xl object-cover h-56 w-full shadow-2xl translate-y-8" />
                <img src="https://images.unsplash.com/photo-1618477461853-cf6ed80faba5?auto=format&fit=crop&w=800&q=80" alt="Warm clothing donation" className="rounded-2xl object-cover h-56 w-full shadow-2xl" />
                <img src="https://images.unsplash.com/photo-1578357078586-491adf1aa5ba?auto=format&fit=crop&w=800&q=80" alt="Volunteers distributing aid" className="rounded-2xl object-cover h-56 w-full shadow-2xl translate-y-8" />
                <div className="rounded-2xl bg-slate-900/80 border border-slate-700 p-6 flex flex-col justify-center shadow-2xl backdrop-blur">
                  <p className="text-3xl font-extrabold text-amber-400">24/7</p>
                  <p className="mt-2 text-slate-300">Coordination that works around the clock when winter hits hardest.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
        <a href="#mission" className="absolute bottom-8 left-1/2 -translate-x-1/2 text-slate-400 hover:text-amber-300 transition flex flex-col items-center gap-2 text-xs tracking-widest uppercase">
          <span>Scroll</span>
          <span className="h-8 w-px bg-gradient-to-b from-amber-400 to-transparent animate-bounce" />
        </a>
      </section>

      <section className="border-y border-slate-800 bg-slate-900/40">
        <div className="mx-auto max-w-7xl px-4 py-10 grid grid-cols-2 md:grid-cols-4 gap-8">
          {stats.map((s) => (
            <div key={s.label} className="reveal text-center">
              <s.icon className="mx-auto mb-3 text-amber-400" size={26} />
              <p className="text-3xl font-extrabold text-white">{s.value}</p>
              <p className="mt-1 text-sm text-slate-400">{s.label}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="mission" className="py-24">
        <div className="mx-auto max-w-7xl px-4 grid lg:grid-cols-2 gap-14 items-center">
          <div className="reveal relative">
            <div className="absolute -top-4 -left-4 h-24 w-24 rounded-full bg-amber-400/20 blur-2xl" />
            <img src="https://images.unsplash.com/photo-1469571486292-0ba58a3f068b?auto=format&fit=crop&w=1200&q=80" alt="Volunteers supporting people in need" className="relative rounded-3xl object-cover w-full h-[440px] shadow-2xl" />
            <div className="absolute -bottom-6 -right-2 md:right-6 bg-slate-900 border border-slate-700 rounded-2xl p-5 shadow-xl max-w-xs">
              <p className="text-amber-400 font-bold text-lg">Our Promise</p>
              <p className="mt-1 text-sm text-slate-300">Every request is seen. Every person matters. Every winter, we act together.</p>
            </div>
          </div>
          <div className="reveal">
            <p className="text-amber-400 font-semibold tracking-widest uppercase text-sm">Our Mission</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-bold leading-tight">Turning compassion into <span className="text-amber-400">coordinated action.</span></h2>
            <p className="mt-6 text-slate-300 leading-relaxed">
              Winter can be life-threatening for people without shelter, warm clothing, or a hot meal. WarmthOS was built to close the gap between those who need help and those ready to give it.
            </p>
            <p className="mt-4 text-slate-300 leading-relaxed">
              We bring citizens, NGOs, volunteers, and administrators onto one trusted platform so relief is not just well-intentioned, but well-organized, transparent, and fast.
            </p>
            <div className="mt-8 space-y-4">
              {[
                ['Dignity first', 'We treat every person with respect, privacy, and care.'],
                ['Community powered', 'Local volunteers and NGOs are at the heart of every drive.'],
                ['Technology for good', 'AI helps us prioritize urgent needs and reach people sooner.'],
              ].map(([title, desc]) => (
                <div key={title} className="flex gap-4">
                  <span className="mt-1 h-2.5 w-2.5 rounded-full bg-amber-400 flex-shrink-0" />
                  <div><p className="font-semibold text-slate-100">{title}</p><p className="text-sm text-slate-400">{desc}</p></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="work" className="py-24 bg-slate-900/30 border-y border-slate-800/60">
        <div className="mx-auto max-w-7xl px-4">
          <div className="reveal max-w-2xl">
            <p className="text-amber-400 font-semibold tracking-widest uppercase text-sm">What We Do</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-bold">One platform. <span className="text-amber-400">Real impact.</span></h2>
            <p className="mt-4 text-slate-400">WarmthOS handles the full journey of winter relief, from a cry for help to a warm delivery at the door.</p>
          </div>
          <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {work.map((w) => (
              <div key={w.title} className="reveal card hover-lift group">
                <div className="h-12 w-12 rounded-xl bg-amber-400/10 text-amber-400 flex items-center justify-center group-hover:bg-amber-400 group-hover:text-slate-950 transition">
                  <w.icon size={24} />
                </div>
                <h3 className="mt-5 text-lg font-semibold">{w.title}</h3>
                <p className="mt-2 text-sm text-slate-400 leading-relaxed">{w.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="drives" className="py-24">
        <div className="mx-auto max-w-7xl px-4">
          <div className="reveal flex flex-col md:flex-row md:items-end md:justify-between gap-6">
            <div className="max-w-2xl">
              <p className="text-amber-400 font-semibold tracking-widest uppercase text-sm">Past Drives</p>
              <h2 className="mt-3 text-3xl sm:text-4xl font-bold">Moments that <span className="text-amber-400">made a difference.</span></h2>
              <p className="mt-4 text-slate-400">A glimpse of the relief drives our community has carried out together.</p>
            </div>
            <Link to={user ? dash : '/register'} className="inline-flex items-center gap-2 text-amber-300 hover:text-amber-200 font-medium">
              Be part of the next one <ArrowRight size={18} />
            </Link>
          </div>
          <div className="mt-12 grid md:grid-cols-3 gap-8">
            {drives.map((d) => (
              <article key={d.title} className="reveal group rounded-2xl overflow-hidden border border-slate-800 bg-slate-900/60 hover-lift">
                <div className="relative h-60 overflow-hidden">
                  <img src={d.img} alt={d.title} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                  <div className="absolute top-4 left-4 rounded-full bg-slate-950/70 backdrop-blur px-3 py-1 text-xs text-amber-200 border border-white/10">{d.tag}</div>
                </div>
                <div className="p-6">
                  <p className="text-xs font-semibold tracking-wider text-amber-400 uppercase">{d.impact}</p>
                  <h3 className="mt-2 text-xl font-semibold">{d.title}</h3>
                  <p className="mt-2 text-sm text-slate-400 leading-relaxed">{d.desc}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="voices" className="py-24 bg-slate-900/30 border-y border-slate-800/60">
        <div className="mx-auto max-w-7xl px-4">
          <div className="reveal text-center max-w-2xl mx-auto">
            <p className="text-amber-400 font-semibold tracking-widest uppercase text-sm">Voices of Warmth</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-bold">Stories from our <span className="text-amber-400">community.</span></h2>
            <p className="mt-4 text-slate-400">Real words from the people we serve and the people who make it possible.</p>
          </div>
          <div className="mt-12 grid md:grid-cols-3 gap-6">
            {testimonials.map((t) => (
              <div key={t.name} className="reveal card hover-lift flex flex-col">
                <Quote className="text-amber-400/60 mb-4" size={28} />
                <p className="text-slate-300 leading-relaxed flex-1">"{t.quote}"</p>
                <div className="mt-6 flex items-center gap-4">
                  <img src={t.img} alt={t.name} className="h-12 w-12 rounded-full object-cover border border-slate-700" />
                  <div>
                    <p className="font-semibold text-slate-100">{t.name}</p>
                    <p className="text-xs text-slate-400">{t.role}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="members" className="py-24">
        <div className="mx-auto max-w-7xl px-4">
          <div className="reveal max-w-2xl">
            <p className="text-amber-400 font-semibold tracking-widest uppercase text-sm">Our Network</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-bold">People & partners behind <span className="text-amber-400">the warmth.</span></h2>
            <p className="mt-4 text-slate-400">NGOs, volunteers, and community groups working hand in hand to reach those in need.</p>
          </div>
          <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {members.map((m) => (
              <div key={m.name} className="reveal group relative rounded-2xl overflow-hidden border border-slate-800 h-72 hover-lift">
                <img src={m.img} alt={m.name} className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent" />
                <div className="absolute bottom-0 p-5">
                  <p className="text-xs text-amber-300 font-medium uppercase tracking-wider">{m.type}</p>
                  <p className="mt-1 text-lg font-semibold text-white">{m.name}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4">
          <div className="reveal relative overflow-hidden rounded-3xl border border-amber-400/20 bg-gradient-to-r from-amber-500/15 via-slate-900 to-slate-900 p-10 md:p-14 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
            <div className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-amber-400/10 blur-3xl" />
            <div className="relative">
              <h2 className="text-3xl sm:text-4xl font-bold">Bring warmth to someone’s winter.</h2>
              <p className="mt-3 text-slate-300 max-w-xl">Whether you need help, want to volunteer, or represent an NGO, there’s a place for you at WarmthOS.</p>
            </div>
            <div className="relative flex flex-wrap gap-4">
              <Link to="/register" className="btn-primary px-6 py-3 text-base gap-2">Get Started <ArrowRight size={18} /></Link>
              <Link to="/login" className="btn-secondary px-6 py-3 text-base">Sign in</Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-800 bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 py-14 grid md:grid-cols-4 gap-10">
          <div className="md:col-span-2">
            <div className="flex items-center gap-2">
              <span className="inline-block h-3 w-3 rounded-full bg-amber-400" />
              <span className="text-xl font-bold">Warmth<span className="text-amber-400">OS</span></span>
            </div>
            <p className="mt-4 text-slate-400 max-w-sm leading-relaxed">An AI-powered winter relief coordination platform connecting communities to care, faster and with dignity.</p>
          </div>
          <div>
            <p className="font-semibold text-slate-100">Platform</p>
            <ul className="mt-4 space-y-2 text-sm text-slate-400">
              <li><a href="#mission" className="hover:text-amber-300">Our Mission</a></li>
              <li><a href="#work" className="hover:text-amber-300">What We Do</a></li>
              <li><a href="#drives" className="hover:text-amber-300">Past Drives</a></li>
              <li><a href="#voices" className="hover:text-amber-300">Voices</a></li>
            </ul>
          </div>
          <div>
            <p className="font-semibold text-slate-100">Get Involved</p>
            <ul className="mt-4 space-y-2 text-sm text-slate-400">
              <li><Link to="/register" className="hover:text-amber-300">Create an account</Link></li>
              <li><Link to="/login" className="hover:text-amber-300">Sign in</Link></li>
              <li><span className="text-slate-500">Partner with us (coming soon)</span></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-slate-800">
          <div className="mx-auto max-w-7xl px-4 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-sm text-slate-500">
            <p>© 2026 WarmthOS. Built with care for the community.</p>
            <p className="flex items-center gap-1">Made with <HeartHandshake size={14} className="text-amber-400" /> for those who need it most.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

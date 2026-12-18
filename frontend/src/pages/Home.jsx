import { Link } from 'react-router-dom';
import { ArrowRight, HeartHandshake, Users, Truck, HandHeart } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import PublicNav from '../components/PublicNav';
import PublicFooter from '../components/PublicFooter';

const stats = [
  { value: '12,000+', label: 'Lives Touched', icon: HeartHandshake },
  { value: '85+', label: 'Relief Drives', icon: Truck },
  { value: '320+', label: 'Volunteers', icon: Users },
  { value: '40+', label: 'NGO Partners', icon: HandHeart },
];

export default function Home() {
  const { user } = useAuth() || {};
  const dash = user ? ({ ADMIN: '/admin', NGO: '/ngo', VOLUNTEER: '/volunteer', CITIZEN: '/citizen' }[user.role] || '/citizen') : '/login';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 overflow-x-hidden">
      <PublicNav />

      <section className="relative min-h-[92vh] flex items-center pt-24">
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
              <Link to="/about" className="btn-secondary px-6 py-3 text-base">Learn more</Link>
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
      </section>

      <section className="border-y border-slate-800 bg-slate-900/40">
        <div className="mx-auto max-w-7xl px-4 py-10 grid grid-cols-2 md:grid-cols-4 gap-8">
          {stats.map((s) => (
            <div key={s.label} className="text-center">
              <s.icon className="mx-auto mb-3 text-amber-400" size={26} />
              <p className="text-3xl font-extrabold text-white">{s.value}</p>
              <p className="mt-1 text-sm text-slate-400">{s.label}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="py-24">
        <div className="mx-auto max-w-7xl px-4">
          <div className="max-w-2xl">
            <p className="text-amber-400 font-semibold tracking-widest uppercase text-sm">Explore WarmthOS</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-bold">More than a platform. <span className="text-amber-400">A movement.</span></h2>
            <p className="mt-4 text-slate-400">Learn about our mission, the work we do, and the people who make it possible.</p>
          </div>
          <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              { to: '/about', title: 'About Us', desc: 'Our story, mission, and the values that guide every action.', img: 'https://images.unsplash.com/photo-1469571486292-0ba58a3f068b?auto=format&fit=crop&w=900&q=80' },
              { to: '/work', title: 'What We Do', desc: 'How we coordinate relief from request to warm delivery.', img: 'https://images.unsplash.com/photo-1593113598332-cd288d649433?auto=format&fit=crop&w=900&q=80' },
              { to: '/drives', title: 'Past Drives', desc: 'Real relief drives and the impact we created together.', img: 'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=900&q=80' },
              { to: '/memories', title: 'Memories', desc: 'Moments of care, kindness, and community in action.', img: 'https://images.unsplash.com/photo-1532629345422-7515f3d16bb6?auto=format&fit=crop&w=900&q=80' },
            ].map((c) => (
              <Link key={c.to} to={c.to} className="group relative rounded-2xl overflow-hidden border border-slate-800 h-80 hover-lift block">
                <img src={c.img} alt={c.title} className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />
                <div className="absolute bottom-0 p-6">
                  <h3 className="text-xl font-semibold text-white">{c.title}</h3>
                  <p className="mt-2 text-sm text-slate-300">{c.desc}</p>
                  <span className="mt-4 inline-flex items-center gap-2 text-amber-300 text-sm font-medium">Explore <ArrowRight size={16} /></span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4">
          <div className="relative overflow-hidden rounded-3xl border border-amber-400/20 bg-gradient-to-r from-amber-500/15 via-slate-900 to-slate-900 p-10 md:p-14 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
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

      <PublicFooter />
    </div>
  );
}

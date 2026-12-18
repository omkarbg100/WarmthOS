import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Bell, CheckCircle2, ClipboardList, Clock3, HandCoins, HeartHandshake, LifeBuoy, MapPin, ShieldCheck,
} from 'lucide-react';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { statusLabel, statusTone, timeAgo, titleCase, urgencyTone } from '../../utils/format';
import StatCard from '../../components/portal/StatCard';
import StatusBadge from '../../components/portal/StatusBadge';
import LiveReliefMap from '../../components/portal/LiveReliefMap';

export default function CitizenDashboard() {
  const { user } = useAuth();
  const requests = useQuery({
    queryKey: ['my-requests', user?.userId],
    queryFn: async () => (await api.get('/relief/requests')).data.requests || [],
    refetchInterval: 30000,
  });
  const shelters = useQuery({
    queryKey: ['public-shelters'],
    queryFn: async () => (await api.get('/public/shelters')).data.shelters || [],
  });
  const notifications = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await api.get('/notifications')).data.notifications || [],
  });

  const rows = requests.data || [];
  const active = rows.filter((request) => !['DELIVERED', 'REJECTED', 'CANCELLED'].includes(request.status));
  const delivered = rows.filter((request) => request.status === 'DELIVERED');
  const shelterRows = shelters.data || [];
  const nearby = useMemo(() => {
    const region = user?.region || '';
    return [...shelterRows].sort((a, b) => {
      const aMatch = a.region === region ? 0 : 1;
      const bMatch = b.region === region ? 0 : 1;
      return aMatch - bMatch || String(a.name || '').localeCompare(String(b.name || ''));
    });
  }, [shelterRows, user?.region]);
  const unread = (notifications.data || []).filter((item) => !item.read).slice(0, 3);

  const markers = nearby.map((shelter) => ({
    id: shelter.ngoId,
    kind: 'shelter',
    latitude: shelter.latitude,
    longitude: shelter.longitude,
    title: shelter.name,
    subtitle: `${shelter.region} · Verified support point`,
    detail: `${shelter.address || 'Address not listed'} · ${(shelter.categories || []).map(titleCase).join(', ') || 'General relief'}`,
  }));

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-3xl bg-navy p-6 text-white shadow-panel sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-accent/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 right-24 h-56 w-56 rounded-full bg-verified/20 blur-3xl" />
        <div className="relative max-w-2xl">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent">Citizen care</p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">Hi {String(user?.name || 'there').split(' ')[0]}, how can we help today?</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-300">Request winter relief, follow every step from review to delivery, and find verified nearby shelters. AI helps prioritize; real people review and approve every dispatch.</p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <Link to="/citizen/new" className="btn-primary"><HandCoins size={16} /> Request assistance</Link>
            <Link to="/citizen/shelters" className="btn-secondary border-white/15 bg-white/10 text-white hover:bg-white/15"><MapPin size={16} /> Nearby shelters</Link>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Active requests" value={active.length} icon={ClipboardList} tone="accent" hint="Requests in review, assigned, or on the way." loading={requests.isLoading} />
        <StatCard label="Delivered" value={delivered.length} icon={CheckCircle2} tone="success" hint="Completed relief deliveries to you." loading={requests.isLoading} />
        <StatCard label="Verified shelters" value={shelterRows.length} icon={LifeBuoy} tone="info" hint={user?.region ? `${nearby.filter((s) => s.region === user.region).length} listed in ${user.region}.` : 'Admin-verified support points.'} loading={shelters.isLoading} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.25fr_1fr]">
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-navy">Your recent requests</h2>
              <p className="text-xs text-slate-500">Live status from submission through delivery.</p>
            </div>
            <Link to="/citizen/requests" className="btn-ghost btn-xs font-bold">View all <ArrowRight size={13} /></Link>
          </div>

          {requests.isLoading && <div className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
          {requests.error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{requests.error.message}</div>}
          {!requests.isLoading && !requests.error && rows.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-8 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-accent"><HandCoins size={22} /></div>
              <h3 className="mt-3 text-sm font-bold text-navy">No requests yet</h3>
              <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">If you or someone in your household needs blankets, food, medicine, or clothing, submit a request and track it here.</p>
              <Link to="/citizen/new" className="btn-primary mt-4">Request assistance</Link>
            </div>
          )}
          {!requests.isLoading && rows.length > 0 && (
            <div className="space-y-3">
              {[...rows].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0, 4).map((request) => (
                <Link key={request.requestId} to={`/citizen/requests/${request.requestId}`} className="card group flex items-center gap-4 transition hover:border-orange-200 hover:shadow-md">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-accent"><ClipboardList size={19} /></div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-bold text-navy">{titleCase(request.assistanceType)} · {request.quantity} units</p>
                      <StatusBadge tone={urgencyTone(request.urgency)}>{titleCase(request.urgency)}</StatusBadge>
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-500">{request.region} · Submitted {timeAgo(request.createdAt)}</p>
                  </div>
                  <div className="hidden shrink-0 sm:block"><StatusBadge tone={statusTone(request.status)} dot>{statusLabel(request.status)}</StatusBadge></div>
                  <ArrowRight size={16} className="shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-accent" />
                </Link>
              ))}
            </div>
          )}

          <div className="card">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-navy">Verified support near you</h2>
                <p className="text-xs text-slate-500">Admin-verified organizations only. Exact private request locations are never shown on public maps.</p>
              </div>
              <Link to="/citizen/shelters" className="btn-ghost btn-xs font-bold">All shelters</Link>
            </div>
            <div className="mt-4">
              <LiveReliefMap markers={markers} height="300px" emptyMessage="Verified shelter locations will appear here." />
            </div>
          </div>
        </section>

        <aside className="space-y-4">
          <div className="card">
            <h2 className="text-base font-extrabold text-navy">How requesting works</h2>
            <ol className="mt-4 space-y-4">
              {[
                { icon: HandCoins, title: 'Tell us what you need', text: 'Share your region, assistance type, quantity, urgency, and a short description.' },
                { icon: HeartHandshake, title: 'AI analyzes, people decide', text: 'A deterministic model scores priority and suggests nearby NGOs. A human coordinator at an NGO or admin team reviews and approves.' },
                { icon: CheckCircle2, title: 'Track delivery', text: 'Once assigned, follow pickup and delivery progress live until the relief reaches you.' },
              ].map(({ icon: Icon, title, text }, index) => (
                <li key={title} className="flex gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-canvas text-navy"><Icon size={17} /></span>
                  <div>
                    <p className="text-sm font-bold text-navy">{index + 1}. {title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="card">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><Bell size={17} className="text-accent" /> Updates</h2>
              <Link to="/notifications" className="btn-ghost btn-xs font-bold">All notifications</Link>
            </div>
            {unread.length === 0 && <p className="mt-3 rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">No unread updates. We will notify you as your request progresses.</p>}
            {unread.length > 0 && (
              <div className="mt-3 space-y-2.5">
                {unread.map((item) => (
                  <Link key={item.notificationId} to="/notifications" className="block rounded-xl border border-slate-100 bg-canvas/60 p-3 transition hover:border-orange-200">
                    <p className="text-xs font-semibold text-navy">{titleCase(item.event)}</p>
                    <p className="mt-0.5 text-xs text-slate-600">{item.message}</p>
                    <p className="mt-1 flex items-center gap-1 text-[10px] text-slate-400"><Clock3 size={10} /> {timeAgo(item.createdAt)}</p>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {nearby.length > 0 && (
            <div className="card">
              <h2 className="text-base font-extrabold text-navy">Shelter list</h2>
              <div className="mt-3 space-y-2.5">
                {nearby.slice(0, 3).map((shelter) => (
                  <div key={shelter.ngoId} className="rounded-xl border border-slate-100 bg-canvas/60 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold text-navy">{shelter.name}</p>
                      <ShieldCheck size={15} className="shrink-0 text-verified" />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{shelter.address || 'Address not listed'} · {shelter.region}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{(shelter.categories || []).map(titleCase).join(', ') || 'General relief'}</p>
                  </div>
                ))}
              </div>
              <Link to="/citizen/shelters" className="btn-secondary mt-3 w-full">Open shelter map</Link>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

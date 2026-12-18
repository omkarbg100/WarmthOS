import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { MapPin, Search, Users, UserCheck } from 'lucide-react';
import { api } from '../../config/api';
import { useActiveNgo } from '../../hooks/useActiveNgo';
import { statusLabel, statusTone, timeAgo, titleCase } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatusBadge from '../../components/portal/StatusBadge';
import StatCard from '../../components/portal/StatCard';
import EmptyState from '../../components/portal/EmptyState';
import LiveReliefMap from '../../components/portal/LiveReliefMap';

const AVAILABILITY_FILTERS = ['ALL', 'AVAILABLE', 'BUSY', 'OFFLINE'];

export default function Volunteers() {
  const { ngo, ngoId, isLoading: ngoLoading, error: ngoError } = useActiveNgo();
  const [availability, setAvailability] = useState('ALL');
  const [region, setRegion] = useState('');
  const [search, setSearch] = useState('');

  const { data: volunteers = [], isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['volunteers', 'directory'],
    queryFn: async () => (await api.get('/auth/volunteers')).data.volunteers || [],
    refetchInterval: 30000,
  });

  const regions = useMemo(() => [...new Set(volunteers.map((volunteer) => volunteer.region).filter(Boolean))].sort(), [volunteers]);
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return volunteers.filter((volunteer) => {
      if (availability !== 'ALL' && volunteer.availability !== availability) return false;
      if (region && volunteer.region !== region) return false;
      if (query && ![volunteer.name, volunteer.region, volunteer.vehicle, ...(volunteer.skills || [])].some((value) => String(value || '').toLowerCase().includes(query))) return false;
      return true;
    });
  }, [volunteers, availability, region, search]);

  const availableNow = volunteers.filter((volunteer) => volunteer.availability === 'AVAILABLE' && !volunteer.isReserved);
  const markers = filtered.filter((volunteer) => volunteer.latitude != null && volunteer.longitude != null).map((volunteer) => ({
    id: volunteer.volunteerId,
    kind: 'volunteer',
    latitude: volunteer.latitude,
    longitude: volunteer.longitude,
    title: volunteer.name || 'Volunteer',
    subtitle: `${volunteer.region || 'Region not set'} · ${statusLabel(volunteer.availability)}${volunteer.isReserved ? ' · reserved' : ''}`,
    detail: `${volunteer.vehicle || 'No vehicle listed'} · ${(volunteer.skills || []).join(', ') || 'No skills listed'}`,
    radius: 7,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="People & coverage"
        title="Volunteer directory"
        subtitle={ngo ? `Available capacity and delivery skills for ${ngo.name}. Names and regions help you choose a manual assignment with confidence.` : 'Available volunteer capacity across the network.'}
        actions={(
          <>
            <Link to="/ngo/assignments" className="btn-secondary">Assignments</Link>
            <button type="button" className="btn-secondary" onClick={() => refetch()} disabled={isFetching}>{isFetching ? 'Refreshing…' : 'Refresh'}</button>
          </>
        )}
      />

      {ngoError && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load NGO profiles: {ngoError.message}</div>}
      {!ngoLoading && !ngoError && !ngoId && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Your account has no linked NGO profile. The directory below is still visible for ADMIN/NGO accounts, but link an organization to manage dispatches. <Link to="/ngo/settings" className="font-semibold underline">Organization Settings</Link></div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Volunteers in view" value={filtered.length} icon={Users} tone="info" hint={`${volunteers.length} total registered volunteer profiles.`} loading={isLoading} />
        <StatCard label="Available & unreserved" value={availableNow.length} icon={UserCheck} tone="success" hint="Eligible to be assigned or claim bundles." loading={isLoading} />
        <StatCard label="Regions covered" value={regions.length} icon={MapPin} tone="indigo" hint="Distinct volunteer regions reported." loading={isLoading} />
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {AVAILABILITY_FILTERS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setAvailability(value)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${availability === value ? 'bg-navy text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'}`}
            >
              {value === 'ALL' ? 'All availability' : statusLabel(value)}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <select className="input sm:w-44" value={region} onChange={(event) => setRegion(event.target.value)} aria-label="Filter volunteers by region">
            <option value="">All regions</option>
            {regions.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <label className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="input pl-9 sm:w-56" placeholder="Search name, skill…" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
        </div>
      </div>

      {error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load volunteers: {error.message} <button type="button" className="font-semibold underline" onClick={() => refetch()}>Try again</button></div>}

      <div className="grid gap-6 xl:grid-cols-[1.25fr_1fr]">
        <div>
          {isLoading && <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
          {!isLoading && !error && filtered.length === 0 && (
            <EmptyState icon={Users} title="No volunteers match these filters" description="Try clearing the region or skill search to see the broader volunteer network." />
          )}
          {!isLoading && filtered.length > 0 && (
            <div className="table-shell">
              <table>
                <thead>
                  <tr><th>Volunteer</th><th>Region</th><th>Availability</th><th>Skills & vehicle</th><th>Updated</th></tr>
                </thead>
                <tbody>
                  {filtered.map((volunteer) => (
                    <tr key={volunteer.volunteerId}>
                      <td>
                        <p className="font-semibold text-navy">{volunteer.name || 'Volunteer'}</p>
                        <p className="font-mono text-[10px] text-slate-400">{volunteer.volunteerId}</p>
                      </td>
                      <td className="text-slate-600">{volunteer.region || '—'}</td>
                      <td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge tone={statusTone(volunteer.availability)} dot>{statusLabel(volunteer.availability)}</StatusBadge>
                          {volunteer.isReserved && <StatusBadge tone="warning">Reserved</StatusBadge>}
                        </div>
                      </td>
                      <td>
                        <p className="text-xs text-slate-600">{volunteer.vehicle || 'Vehicle not listed'}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">{(volunteer.skills || []).map(titleCase).join(', ') || 'No skills listed'}</p>
                      </td>
                      <td className="whitespace-nowrap text-xs text-slate-400">{timeAgo(volunteer.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <LiveReliefMap
            markers={markers}
            height="380px"
            emptyMessage="Volunteers with location coordinates will appear here."
          />
          <div className="card">
            <h2 className="text-base font-extrabold text-navy">Assignment guidance</h2>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-slate-600">
              <li className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" /> Only available, unreserved volunteers can be manually approved for a request.</li>
              <li className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" /> Auto-assignment picks the nearest available volunteer in the request region and is still triggered only by your approval.</li>
              <li className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" /> Reservation is released when a delivery completes or is cancelled.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

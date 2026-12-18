import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, Clock3, LifeBuoy, Mail, MapPin, Phone, Search, ShieldCheck } from 'lucide-react';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { formatTime, titleCase } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatCard from '../../components/portal/StatCard';
import StatusBadge from '../../components/portal/StatusBadge';
import EmptyState from '../../components/portal/EmptyState';
import LiveReliefMap from '../../components/portal/LiveReliefMap';

export default function CitizenShelters() {
  const { user } = useAuth();
  const [region, setRegion] = useState('');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');

  const shelters = useQuery({
    queryKey: ['public-shelters'],
    queryFn: async () => (await api.get('/public/shelters')).data.shelters || [],
    refetchInterval: 60000,
  });

  const rows = shelters.data || [];
  const regions = useMemo(() => [...new Set(rows.map((item) => item.region).filter(Boolean))].sort(), [rows]);
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((item) => {
      if (region && item.region !== region) return false;
      if (query && ![item.name, item.region, item.address, ...(item.categories || [])].some((value) => String(value || '').toLowerCase().includes(query))) return false;
      return true;
    }).sort((a, b) => Number(b.region === user?.region) - Number(a.region === user?.region) || String(a.name || '').localeCompare(String(b.name || '')));
  }, [rows, region, search, user?.region]);

  const selected = rows.find((item) => item.ngoId === selectedId) || null;
  const markers = filtered.map((shelter) => ({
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
      <PageHeader
        eyebrow="Nearby Shelters"
        title="Verified shelters & relief points"
        subtitle="Admin-verified organizations where you can seek warmth, supplies, or guidance. Public listings never include citizen requests, names, phone numbers, or private locations."
        actions={<Link to="/citizen/new" className="btn-primary">Request assistance <ArrowRight size={15} /></Link>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Verified points" value={rows.length} icon={ShieldCheck} tone="success" hint="Only organizations verified by a platform admin." loading={shelters.isLoading} />
        <StatCard label="Matching your filters" value={filtered.length} icon={Building2} tone="info" hint="Use region or search to narrow the list." loading={shelters.isLoading} />
        <StatCard label="Listed in your region" value={rows.filter((item) => item.region && item.region === user?.region).length} icon={MapPin} tone="accent" hint={user?.region ? `Your profile region: ${user.region}` : 'Add a region to your profile for better ordering.'} loading={shelters.isLoading} />
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => setRegion('')} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${!region ? 'bg-navy text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'}`}>All regions</button>
          {regions.map((item) => (
            <button key={item} type="button" onClick={() => setRegion(item)} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${region === item ? 'bg-navy text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'}`}>{item}</button>
          ))}
        </div>
        <label className="relative w-full sm:max-w-xs">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Search shelter, area, category…" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
      </div>

      {shelters.error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load verified shelters: {shelters.error.message} <button type="button" className="font-semibold underline" onClick={() => shelters.refetch()}>Try again</button></div>}

      {shelters.isLoading && <div className="h-[500px] animate-pulse rounded-2xl border border-slate-200 bg-white" />}

      {!shelters.isLoading && !shelters.error && (
        <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
          <div className="space-y-4">
            <LiveReliefMap
              markers={markers}
              height="420px"
              onSelect={(marker) => setSelectedId(marker.id)}
              emptyMessage="No verified shelter locations match these filters."
            />
            {filtered.length === 0 ? (
              <EmptyState icon={LifeBuoy} title="No verified shelters match your filters" description="Try choosing all regions or clearing the search. If this is an emergency, contact local emergency services." />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {filtered.map((shelter) => (
                  <article key={shelter.ngoId} className={`card flex flex-col gap-3 transition ${selectedId === shelter.ngoId ? 'border-accent ring-2 ring-accent/15' : 'hover:border-slate-300'}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-base font-extrabold text-navy">{shelter.name}</h2>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500"><MapPin size={12} /> {shelter.region}</p>
                      </div>
                      <StatusBadge tone="success" dot>Verified</StatusBadge>
                    </div>
                    <p className="text-sm leading-relaxed text-slate-600">{shelter.address || 'Address not listed. Contact the organization for exact directions.'}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(shelter.categories || []).map((category) => <StatusBadge key={category} tone="slate">{titleCase(category)}</StatusBadge>)}
                    </div>
                    <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                      {shelter.contactPhone && <a className="flex items-center gap-1.5 font-medium text-navy hover:text-accent" href={`tel:${shelter.contactPhone}`}><Phone size={12} /> {shelter.contactPhone}</a>}
                      {shelter.contactEmail && <a className="flex items-center gap-1.5 font-medium text-navy hover:text-accent" href={`mailto:${shelter.contactEmail}`}><Mail size={12} /> {shelter.contactEmail}</a>}
                      {!shelter.contactPhone && !shelter.contactEmail && <p className="text-slate-400">No public contact details listed.</p>}
                    </div>
                    <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-slate-400">Coverage ~{shelter.coverageRadiusKm ?? 25} km</span>
                      <button type="button" className="btn-secondary btn-xs" onClick={() => setSelectedId(shelter.ngoId)}>View on map</button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          <aside className="space-y-4 xl:sticky xl:top-24 xl:self-start">
            {selected ? (
              <div className="card space-y-3">
                <p className="eyebrow">Selected shelter</p>
                <h2 className="text-lg font-extrabold text-navy">{selected.name}</h2>
                <StatusBadge tone="success" dot>Admin verified</StatusBadge>
                <div className="space-y-2 rounded-xl bg-canvas p-3.5 text-xs leading-relaxed text-slate-600">
                  <p><span className="font-semibold text-navy">Address:</span> {selected.address || 'Not listed'}</p>
                  <p><span className="font-semibold text-navy">Region:</span> {selected.region}</p>
                  <p><span className="font-semibold text-navy">Support:</span> {(selected.categories || []).map(titleCase).join(', ') || 'General relief'}</p>
                  <p><span className="font-semibold text-navy">Coverage:</span> ~{selected.coverageRadiusKm ?? 25} km</p>
                  {selected.contactPhone && <p><span className="font-semibold text-navy">Phone:</span> {selected.contactPhone}</p>}
                  {selected.contactEmail && <p><span className="font-semibold text-navy">Email:</span> {selected.contactEmail}</p>}
                </div>
                <div className="grid gap-2">
                  {selected.contactPhone && <a href={`tel:${selected.contactPhone}`} className="btn-primary w-full"><Phone size={14} /> Call shelter</a>}
                  <button type="button" className="btn-secondary w-full" onClick={() => setSelectedId('')}>Clear selection</button>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-400">Availability can change. Call ahead when possible. This listing is shown because an administrator verified the organization.</p>
              </div>
            ) : (
              <div className="card">
                <p className="eyebrow">Using the shelter map</p>
                <h2 className="mt-1 text-base font-extrabold text-navy">Safe, verified information</h2>
                <div className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
                  <p>Green pins mark admin-verified shelter and relief points only. Unverified or rejected organizations are never shown here.</p>
                  <p>Select a pin or a card to see address, support categories, and public contact information.</p>
                  <p>Your requests and exact home location are never displayed on this public shelter map.</p>
                </div>
                <div className="mt-4 flex items-center gap-2 rounded-xl bg-orange-50 p-3 text-xs leading-relaxed text-orange-800">
                  <Clock3 size={15} className="shrink-0" /> If you need supplies delivered instead of visiting, submit a relief request.
                </div>
                <Link to="/citizen/new" className="btn-primary mt-3 w-full">Request assistance</Link>
              </div>
            )}

            <div className="card">
              <h3 className="text-sm font-extrabold text-navy">Last refreshed</h3>
              <p className="mt-1 text-xs text-slate-500">{formatTime(new Date().toISOString())} · refreshes every minute.</p>
              <button type="button" className="btn-secondary mt-3 w-full" onClick={() => shelters.refetch()} disabled={shelters.isFetching}>{shelters.isFetching ? 'Refreshing…' : 'Refresh shelters'}</button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

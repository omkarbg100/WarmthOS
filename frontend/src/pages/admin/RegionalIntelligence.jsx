import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, Building2, Clock3, Filter, HeartHandshake, MapPin, Package, RefreshCw, SearchCheck,
} from 'lucide-react';
import { api } from '../../config/api';
import { CATEGORIES, REGIONS, formatTime, priorityLabel, priorityTone, statusLabel, statusTone, timeAgo, titleCase, urgencyTone } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatCard from '../../components/portal/StatCard';
import StatusBadge from '../../components/portal/StatusBadge';
import EmptyState from '../../components/portal/EmptyState';
import LiveReliefMap from '../../components/portal/LiveReliefMap';

const REQUEST_STATUSES = ['SUBMITTED', 'PENDING_APPROVAL', 'OPEN_FOR_CLAIM', 'ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'REJECTED', 'CANCELLED'];
const URGENCIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

export default function RegionalIntelligence() {
  const [region, setRegion] = useState('');
  const [category, setCategory] = useState('');
  const [urgency, setUrgency] = useState('');
  const [status, setStatus] = useState('');
  const [selectedMarkerId, setSelectedMarkerId] = useState('');

  const intelligence = useQuery({
    queryKey: ['intelligence'],
    queryFn: async () => (await api.get('/admin/intelligence')).data,
    refetchInterval: 60000,
  });

  const data = intelligence.data || {};
  const allRequests = data.requests || [];
  const ngos = data.ngos || [];
  const volunteers = data.volunteers || [];
  const boardSummary = data.boardSummary || {};
  const pendingDemand = data.pendingDemand || [];
  const stock = data.stock || [];
  const openNeeds = data.openNeeds || [];
  const claimedPickups = data.claimedPickups || [];

  const regionOptions = useMemo(() => {
    const found = new Set([...REGIONS, ...allRequests.map((item) => item.region), ...ngos.map((item) => item.region), ...volunteers.map((item) => item.region)].filter(Boolean));
    return [...found].sort();
  }, [allRequests, ngos, volunteers]);

  const matchesBase = (item) => (
    (!region || item.region === region)
    && (!category || (item.assistanceType || item.category) === category)
    && (!urgency || item.urgency === urgency)
  );

  const filteredRequests = useMemo(() => allRequests.filter((item) => (
    matchesBase(item) && (!status || item.status === status)
  )).sort((a, b) => (
    Number(b.priorityScore ?? -1) - Number(a.priorityScore ?? -1)
    || String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  )), [allRequests, region, category, urgency, status]);

  const filteredNgos = useMemo(() => ngos.filter((item) => !region || item.region === region), [ngos, region]);
  const filteredVolunteers = useMemo(() => volunteers.filter((item) => !region || item.region === region), [volunteers, region]);

  const markers = useMemo(() => {
    const list = [];
    filteredRequests.forEach((request) => {
      if (request.latitude == null || request.longitude == null) return;
      list.push({
        id: `req-${request.requestId}`,
        kind: 'request',
        latitude: request.latitude,
        longitude: request.longitude,
        title: `${titleCase(request.assistanceType)} · ${request.quantity} units`,
        subtitle: `${request.region || 'Unknown region'} · ${statusLabel(request.status)} · ${titleCase(request.urgency)} urgency`,
        detail: `Priority ${request.priorityScore ?? '—'} · submitted ${timeAgo(request.createdAt)}`,
        meta: { type: 'request', request },
      });
    });
    filteredNgos.forEach((ngo) => {
      if (ngo.latitude == null || ngo.longitude == null) return;
      list.push({
        id: `ngo-${ngo.ngoId}`,
        kind: 'ngo',
        latitude: ngo.latitude,
        longitude: ngo.longitude,
        title: ngo.name,
        subtitle: `${ngo.region || 'No region'} · ${titleCase(ngo.verificationStatus)} NGO`,
        detail: `${(ngo.categories || []).map(titleCase).join(', ') || 'No categories'} · coverage ${ngo.coverageRadiusKm ?? 25} km`,
        meta: { type: 'ngo', ngo },
      });
    });
    filteredVolunteers.forEach((volunteer) => {
      if (volunteer.latitude == null || volunteer.longitude == null) return;
      list.push({
        id: `vol-${volunteer.volunteerId}`,
        kind: 'volunteer',
        latitude: volunteer.latitude,
        longitude: volunteer.longitude,
        title: volunteer.name || 'Volunteer',
        subtitle: `${volunteer.region || 'No region'} · ${titleCase(volunteer.availability)}${volunteer.isReserved ? ' · reserved' : ''}`,
        detail: `${(volunteer.skills || []).map(titleCase).join(', ') || 'General support'}${volunteer.vehicle ? ` · ${volunteer.vehicle}` : ''}`,
        meta: { type: 'volunteer', volunteer },
      });
    });
    return list;
  }, [filteredRequests, filteredNgos, filteredVolunteers]);

  const heatPoints = useMemo(() => filteredRequests
    .filter((request) => request.latitude != null && request.longitude != null)
    .map((request) => ({
      id: `heat-${request.requestId}`,
      latitude: request.latitude,
      longitude: request.longitude,
      weight: Math.max(0.75, Math.min(3, Number(request.quantity || 1) / (request.urgency === 'CRITICAL' ? 4 : 8))),
      title: `${titleCase(request.assistanceType)} demand`,
      subtitle: `${request.region || 'Unknown region'} · ${request.quantity} units · ${titleCase(request.urgency)}`,
    })), [filteredRequests]);

  const selectedMarker = markers.find((marker) => marker.id === selectedMarkerId) || null;

  const matchingDemand = useMemo(() => pendingDemand.filter((item) => (
    (!region || item.region === region) && (!category || item.category === category)
  )), [pendingDemand, region, category]);

  const matchingStock = useMemo(() => stock.filter((item) => (
    (!region || item.region === region) && (!category || item.category === category)
  )), [stock, region, category]);

  const matchingNeeds = useMemo(() => openNeeds.filter((item) => (
    (!region || item.region === region) && (!category || item.assistanceType === category)
  )), [openNeeds, region, category]);

  const matchingPickups = useMemo(() => claimedPickups.filter((item) => (
    (!region || item.region === region) && (!category || item.assistanceType === category)
  )), [claimedPickups, region, category]);

  const highPriority = filteredRequests.filter((item) => ['CRITICAL', 'HIGH'].includes(item.urgency) && !['DELIVERED', 'REJECTED', 'CANCELLED'].includes(item.status));
  const mappedCount = markers.length;
  const activeVolunteers = filteredVolunteers.filter((item) => item.availability === 'AVAILABLE' && !item.isReserved).length;
  const hasFilters = Boolean(region || category || urgency || status);
  const clear = () => { setRegion(''); setCategory(''); setUrgency(''); setStatus(''); setSelectedMarkerId(''); };

  const refresh = () => {
    setSelectedMarkerId('');
    intelligence.refetch();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Regional Intelligence"
        title="See demand, capacity, and gaps across regions"
        subtitle="A unified view of relief requests, verified NGO coverage, volunteer capacity, pending demand, and stock health. Use it to direct human review and NGO outreach — intelligence never approves or dispatches on its own."
        actions={(
          <>
            <Link to="/admin/approvals" className="btn-primary">Open approval queue</Link>
            <button type="button" className="btn-secondary" onClick={refresh} disabled={intelligence.isFetching}>
              <RefreshCw size={14} className={intelligence.isFetching ? 'animate-spin' : ''} /> {intelligence.isFetching ? 'Refreshing…' : 'Refresh'}
            </button>
          </>
        )}
      />

      {intelligence.error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load regional intelligence: {intelligence.error.message}</div>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Matching requests" value={filteredRequests.length} icon={MapPin} tone="info" hint={`${highPriority.length} active high or critical priority request(s).`} loading={intelligence.isLoading} />
        <StatCard label="Available volunteers" value={activeVolunteers} icon={HeartHandshake} tone="success" hint={`${filteredVolunteers.length} volunteer profile(s) in scope.`} loading={intelligence.isLoading} />
        <StatCard label="NGO network" value={filteredNgos.filter((item) => item.verificationStatus === 'VERIFIED').length} icon={Building2} tone="accent" hint={`${filteredNgos.filter((item) => item.verificationStatus !== 'VERIFIED').length} pending or unverified.`} loading={intelligence.isLoading} />
        <StatCard label="Pending demand" value={matchingDemand.reduce((sum, item) => sum + Number(item.pendingCount || 0), 0)} icon={Clock3} tone="warning" hint="Requests awaiting human approval in this scope." loading={intelligence.isLoading} />
      </div>

      <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        <label className="block">
          <span className="label">Region</span>
          <select className="input" value={region} onChange={(event) => setRegion(event.target.value)}>
            <option value="">All regions</option>
            {regionOptions.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="label">Assistance category</span>
          <select className="input" value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">All categories</option>
            {CATEGORIES.map((item) => <option key={item} value={item}>{titleCase(item)}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="label">Urgency</span>
          <select className="input" value={urgency} onChange={(event) => setUrgency(event.target.value)}>
            <option value="">All urgencies</option>
            {URGENCIES.map((item) => <option key={item} value={item}>{titleCase(item)}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="label">Request status</span>
          <select className="input" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>
            {REQUEST_STATUSES.map((item) => <option key={item} value={item}>{statusLabel(item)}</option>)}
          </select>
        </label>
        <div className="flex items-end">
          <button type="button" className="btn-secondary w-full" onClick={clear} disabled={!hasFilters}>
            <Filter size={14} /> Clear filters
          </button>
        </div>
      </div>

      {intelligence.isLoading && <div className="h-[500px] animate-pulse rounded-2xl border border-slate-200 bg-white" />}

      {!intelligence.isLoading && !intelligence.error && (
        <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-panel">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-base font-extrabold text-navy">Live regional map</h2>
                <p className="mt-0.5 text-xs text-slate-500">{mappedCount} mapped location(s) · {filteredRequests.length} request(s) · {filteredNgos.length} NGO(s) · {filteredVolunteers.length} volunteer(s)</p>
              </div>
              <span className="mb-0 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-canvas px-2.5 py-1 text-[11px] font-medium text-slate-500">
                <span className="h-1.5 w-1.5 rounded-full bg-verified" /> Updated {formatTime(data.generatedAt)}
              </span>
            </div>
            <div className="p-4">
              <LiveReliefMap
                markers={markers}
                heatPoints={heatPoints}
                height="470px"
                onSelect={(marker) => setSelectedMarkerId(marker.id)}
                emptyMessage="No mapped requests, NGOs, or volunteers match these filters."
              />
            </div>
          </div>

          <aside className="space-y-4">
            {selectedMarker ? (
              <div className="card space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="eyebrow">Map selection</p>
                    <h2 className="mt-1 text-lg font-extrabold text-navy">{selectedMarker.title}</h2>
                  </div>
                  <StatusBadge tone={selectedMarker.kind === 'request' ? urgencyTone(selectedMarker.meta?.request?.urgency) : selectedMarker.kind === 'ngo' ? statusTone(selectedMarker.meta?.ngo?.verificationStatus) : 'info'}>
                    {selectedMarker.kind === 'request' ? titleCase(selectedMarker.meta?.request?.urgency || 'Request') : selectedMarker.kind === 'ngo' ? titleCase(selectedMarker.meta?.ngo?.verificationStatus || 'NGO') : 'Volunteer'}
                  </StatusBadge>
                </div>
                <p className="text-xs leading-relaxed text-slate-600">{selectedMarker.subtitle}</p>
                <p className="rounded-xl bg-canvas p-3 text-xs leading-relaxed text-slate-600">{selectedMarker.detail}</p>

                {selectedMarker.meta?.type === 'request' && (
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between gap-3"><span className="text-slate-500">Quantity</span><span className="font-semibold text-navy">{selectedMarker.meta.request.quantity} units</span></div>
                    <div className="flex justify-between gap-3"><span className="text-slate-500">Priority</span><span className="font-semibold text-navy">{selectedMarker.meta.request.priorityScore ?? 'Not scored'}</span></div>
                    <div className="flex justify-between gap-3"><span className="text-slate-500">Status</span><span className="font-semibold text-navy">{statusLabel(selectedMarker.meta.request.status)}</span></div>
                    <div className="flex justify-between gap-3"><span className="text-slate-500">Submitted</span><span className="font-semibold text-navy">{timeAgo(selectedMarker.meta.request.createdAt)}</span></div>
                    {['PENDING_APPROVAL', 'OPEN_FOR_CLAIM', 'SUBMITTED'].includes(selectedMarker.meta.request.status) && (
                      <Link to="/admin/approvals" className="btn-primary mt-2 w-full">Go to approval queue</Link>
                    )}
                  </div>
                )}
                {selectedMarker.meta?.type === 'ngo' && (
                  <div className="space-y-2 text-xs">
                    {(selectedMarker.meta.ngo.programs || []).length > 0 && (
                      <p className="rounded-xl bg-canvas p-3 text-xs leading-relaxed text-slate-600"><span className="font-semibold text-slate-700">Programs:</span> {(selectedMarker.meta.ngo.programs || []).join(' · ')}</p>
                    )}
                    <div className="flex justify-between gap-3"><span className="text-slate-500">Verification</span><span className="font-semibold text-navy">{titleCase(selectedMarker.meta.ngo.verificationStatus)}</span></div>
                    <div className="flex justify-between gap-3"><span className="text-slate-500">Coverage radius</span><span className="font-semibold text-navy">{selectedMarker.meta.ngo.coverageRadiusKm ?? 25} km</span></div>
                    <div className="flex justify-between gap-3"><span className="text-slate-500">Contact</span><span className="max-w-[180px] truncate font-semibold text-navy">{selectedMarker.meta.ngo.contactEmail || selectedMarker.meta.ngo.contactPhone || '—'}</span></div>
                    <Link to="/admin/ngos" className="btn-secondary mt-2 w-full">Open NGO verification</Link>
                  </div>
                )}
                {selectedMarker.meta?.type === 'volunteer' && (
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between gap-3"><span className="text-slate-500">Availability</span><span className="font-semibold text-navy">{titleCase(selectedMarker.meta.volunteer.availability)}</span></div>
                    <div className="flex justify-between gap-3"><span className="text-slate-500">Reserved</span><span className="font-semibold text-navy">{selectedMarker.meta.volunteer.isReserved ? 'Yes' : 'No'}</span></div>
                    <div className="flex justify-between gap-3"><span className="text-slate-500">Vehicle</span><span className="font-semibold text-navy">{selectedMarker.meta.volunteer.vehicle || '—'}</span></div>
                  </div>
                )}
                <button type="button" className="btn-secondary w-full" onClick={() => setSelectedMarkerId('')}>Clear selection</button>
              </div>
            ) : (
              <div className="card">
                <h2 className="text-base font-extrabold text-navy">Network snapshot</h2>
                <p className="mt-1 text-xs text-slate-500">Select any pin on the map to inspect the underlying record.</p>
                <div className="mt-4 space-y-3">
                  <SnapshotRow label="Open bundles for claim" value={matchingNeeds.length} hint={`${matchingNeeds.reduce((sum, item) => sum + Number(item.quantity || 0), 0)} units reserved and waiting for volunteers.`} />
                  <SnapshotRow label="Active pickups" value={matchingPickups.length} hint={`${boardSummary.activePickups ?? 0} active across the network; ${boardSummary.atRiskPickups ?? 0} at risk of delay.`} />
                  <SnapshotRow label="Pending demand" value={matchingDemand.length} hint={`${matchingDemand.reduce((sum, item) => sum + Number(item.requestedQuantity || 0), 0)} requested units in matching groups.`} />
                  <SnapshotRow label="Stock rows in scope" value={matchingStock.length} hint={`${matchingStock.reduce((sum, item) => sum + Number(item.availableQuantity ?? item.available ?? 0), 0)} available units reported.`} />
                </div>
              </div>
            )}

            <div className="card">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><AlertTriangle size={17} className="text-accent" /> Attention signals</h2>
              <div className="mt-3 space-y-2.5 text-xs leading-relaxed">
                <p className="flex items-start justify-between gap-3 rounded-xl bg-canvas p-3"><span className="text-slate-600">High / critical requests outside terminal states in scope</span><strong className="text-lg text-navy">{highPriority.length}</strong></p>
                <p className="flex items-start justify-between gap-3 rounded-xl bg-canvas p-3"><span className="text-slate-600">Stale items on live board (all regions)</span><strong className="text-lg text-navy">{boardSummary.staleCount ?? 0}</strong></p>
                <p className="flex items-start justify-between gap-3 rounded-xl bg-canvas p-3"><span className="text-slate-600">Pending or unverified NGOs in scope</span><strong className="text-lg text-navy">{filteredNgos.filter((item) => item.verificationStatus !== 'VERIFIED').length}</strong></p>
              </div>
            </div>
          </aside>
        </div>
      )}

      <section className="table-shell">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><SearchCheck size={17} className="text-accent" /> Priority request queue in scope</h2>
            <p className="mt-0.5 text-xs text-slate-500">Sorted by advisory priority score. Human review determines next action.</p>
          </div>
          <Link to="/admin/approvals" className="btn-secondary btn-xs">Approval queue</Link>
        </div>
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr><th>Request</th><th>Region</th><th>Need</th><th>Urgency</th><th>Priority</th><th>Status</th><th>Submitted</th></tr>
            </thead>
            <tbody>
              {filteredRequests.slice(0, 25).map((request) => (
                <tr key={request.requestId}>
                  <td className="font-mono text-[11px] font-semibold text-navy">{request.requestId.slice(0, 16)}…</td>
                  <td className="font-medium text-navy">{request.region || '—'}</td>
                  <td>{titleCase(request.assistanceType)} · {request.quantity} units</td>
                  <td><StatusBadge tone={urgencyTone(request.urgency)}>{titleCase(request.urgency)}</StatusBadge></td>
                  <td><StatusBadge tone={priorityTone(request.priorityScore)}>{request.priorityScore != null ? `${priorityLabel(request.priorityScore)} · ${request.priorityScore}` : 'Not scored'}</StatusBadge></td>
                  <td><StatusBadge tone={statusTone(request.status)} dot>{statusLabel(request.status)}</StatusBadge></td>
                  <td className="whitespace-nowrap text-xs text-slate-500">{timeAgo(request.createdAt)}</td>
                </tr>
              ))}
              {filteredRequests.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6">
                    <EmptyState icon={MapPin} title="No requests match these filters" description="Change the region, category, urgency, or status filters to inspect other requests." action={<button type="button" className="btn-secondary" onClick={clear}>Clear filters</button>} />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {filteredRequests.length > 25 && <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-400">Showing top 25 of {filteredRequests.length} matching requests. Narrow the filters to focus.</p>}
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="table-shell">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><Clock3 size={17} className="text-accent" /> Pending demand by region & category</h2>
              <p className="mt-0.5 text-xs text-slate-500">Requests waiting on human approval in this scope.</p>
            </div>
            <StatusBadge tone="slate">{matchingDemand.length} group(s)</StatusBadge>
          </div>
          <div className="max-h-[320px] overflow-auto">
            <table>
              <thead><tr><th>Region</th><th>Category</th><th>Requests</th><th>Units</th><th>Oldest</th></tr></thead>
              <tbody>
                {matchingDemand.map((item) => (
                  <tr key={`${item.region}-${item.category}`}>
                    <td className="font-semibold text-navy">{item.region}</td>
                    <td>{titleCase(item.category)}</td>
                    <td><StatusBadge tone={item.stale ? 'danger' : 'warning'}>{item.pendingCount}</StatusBadge></td>
                    <td>{item.requestedQuantity}</td>
                    <td className="text-xs text-slate-500">{timeAgo(item.oldestRequestAt)}</td>
                  </tr>
                ))}
                {matchingDemand.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-xs text-slate-400">No pending demand in this scope.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="table-shell">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><Package size={17} className="text-accent" /> Stock health in scope</h2>
              <p className="mt-0.5 text-xs text-slate-500">Available versus reserved quantities reported by NGOs.</p>
            </div>
            <StatusBadge tone="slate">{matchingStock.length} row(s)</StatusBadge>
          </div>
          <div className="max-h-[320px] overflow-auto">
            <table>
              <thead><tr><th>Region</th><th>Category</th><th>NGO</th><th>Available</th><th>Reserved</th></tr></thead>
              <tbody>
                {matchingStock.map((item, index) => (
                  <tr key={item.inventoryId || `${item.ngoId}-${item.category}-${index}`}>
                    <td className="font-semibold text-navy">{item.region || '—'}</td>
                    <td>{titleCase(item.category)}</td>
                    <td className="max-w-[140px] truncate font-mono text-[10px] text-slate-500">{item.ngoId}</td>
                    <td><StatusBadge tone={Number(item.availableQuantity ?? 0) <= 5 ? 'warning' : 'success'}>{item.availableQuantity ?? 0}</StatusBadge></td>
                    <td>{item.reservedQuantity ?? 0}</td>
                  </tr>
                ))}
                {matchingStock.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-xs text-slate-400">No stock rows match this scope.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white/70 p-4 text-xs leading-relaxed text-slate-500">
        <strong className="text-navy">How to use this view:</strong> pair pending demand with nearby verified NGOs and available volunteers, then go to the <Link to="/admin/approvals" className="font-semibold text-accent hover:underline">Approval Queue</Link> to take a human decision. Stock and availability can change; the backend re-validates every approval before dispatch.
      </div>
    </div>
  );
}

function SnapshotRow({ label, value, hint }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-canvas/50 p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-bold text-navy">{label}</p>
        <p className="text-xl font-extrabold text-navy">{value}</p>
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{hint}</p>
    </div>
  );
}

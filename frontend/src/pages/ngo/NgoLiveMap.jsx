import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, ClipboardList, MapPin, Package, Users } from 'lucide-react';
import { api } from '../../config/api';
import { useActiveNgo } from '../../hooks/useActiveNgo';
import { priorityLabel, priorityTone, statusLabel, timeAgo, titleCase, urgencyTone } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import LiveReliefMap from '../../components/portal/LiveReliefMap';
import StatusBadge from '../../components/portal/StatusBadge';

const URGENCY_FILTERS = ['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

export default function NgoLiveMap() {
  const { ngoId, ngo, isLoading: ngoLoading, error: ngoError } = useActiveNgo();
  const [urgency, setUrgency] = useState('ALL');
  const [selected, setSelected] = useState(null);

  const pending = useQuery({
    queryKey: ['ngo-map-requests', ngoId],
    queryFn: async () => {
      if (!ngoId) return [];
      const recs = (await api.get('/relief/recommendations', { params: { ngoId } })).data.recommendations || [];
      const rows = await Promise.all(recs.map(async (rec) => {
        try { return (await api.get(`/relief/requests/${rec.requestId}`)).data.request; } catch { return null; }
      }));
      return rows.filter(Boolean);
    },
    enabled: Boolean(ngoId),
    refetchInterval: 30000,
  });
  const shelters = useQuery({
    queryKey: ['public-shelters'],
    queryFn: async () => (await api.get('/public/shelters')).data.shelters || [],
  });
  const volunteers = useQuery({
    queryKey: ['volunteers', 'map'],
    queryFn: async () => (await api.get('/auth/volunteers')).data.volunteers || [],
    enabled: Boolean(ngoId),
  });
  const inventory = useQuery({
    queryKey: ['inv', ngoId],
    queryFn: async () => (await api.get(`/relief/inventory/${ngoId}`)).data.items || [],
    enabled: Boolean(ngoId),
  });
  const assignments = useQuery({
    queryKey: ['assignments', 'ngo-map', ngoId],
    queryFn: async () => (await api.get('/relief/assignments', { params: { ngoId } })).data.assignments || [],
    enabled: Boolean(ngoId),
  });

  const requests = pending.data || [];
  const inventoryItems = inventory.data || [];
  const stockByCategory = useMemo(() => Object.fromEntries(inventoryItems.map((item) => [item.category, Number(item.availableQuantity || 0)])), [inventoryItems]);
  const demandByCategory = useMemo(() => requests.reduce((acc, request) => {
    acc[request.assistanceType] = (acc[request.assistanceType] || 0) + Number(request.quantity || 0);
    return acc;
  }, {}), [requests]);

  const shortageCategories = useMemo(() => {
    const categories = new Set();
    if (ngo?.latitude == null || ngo?.longitude == null) return categories;
    for (const [category, requested] of Object.entries(demandByCategory)) {
      if ((stockByCategory[category] || 0) < requested) categories.add(category);
    }
    for (const item of inventoryItems) {
      if (Number(item.availableQuantity || 0) <= 5) categories.add(item.category);
    }
    return categories;
  }, [demandByCategory, stockByCategory, inventoryItems, ngo]);

  const visibleRequests = urgency === 'ALL' ? requests : requests.filter((request) => request.urgency === urgency);

  const markers = useMemo(() => {
    const rows = [];
    for (const request of visibleRequests) {
      if (request.latitude == null || request.longitude == null) continue;
      rows.push({
        id: request.requestId,
        kind: 'request',
        latitude: request.latitude,
        longitude: request.longitude,
        title: `${titleCase(request.assistanceType)} · ${request.quantity} units`,
        subtitle: `${request.region} · ${titleCase(request.urgency)} urgency`,
        detail: `Priority ${request.priorityScore ?? '—'} · ${timeAgo(request.createdAt)} · ${request.citizenName || 'Citizen'}`,
        radius: request.urgency === 'CRITICAL' ? 10 : 8,
      });
    }
    for (const shelter of (shelters.data || [])) {
      rows.push({
        id: shelter.ngoId,
        kind: 'shelter',
        latitude: shelter.latitude,
        longitude: shelter.longitude,
        title: shelter.name,
        subtitle: `${shelter.region} · Verified shelter`,
        detail: `${shelter.address || 'Address not listed'} · ${(shelter.categories || []).map(titleCase).join(', ') || 'All categories'}`,
      });
    }
    for (const volunteer of (volunteers.data || [])) {
      if (volunteer.latitude == null || volunteer.longitude == null) continue;
      rows.push({
        id: volunteer.volunteerId,
        kind: 'volunteer',
        latitude: volunteer.latitude,
        longitude: volunteer.longitude,
        title: volunteer.name || 'Volunteer',
        subtitle: `${volunteer.region || 'Region not set'} · ${statusLabel(volunteer.availability)}${volunteer.isReserved ? ' · Reserved' : ''}`,
        detail: `${volunteer.vehicle || 'No vehicle listed'} · ${(volunteer.skills || []).map(titleCase).join(', ') || 'No skills listed'}`,
      });
    }
    if (ngo?.latitude != null && ngo?.longitude != null) {
      rows.push({
        id: ngo.ngoId,
        kind: 'ngo',
        latitude: ngo.latitude,
        longitude: ngo.longitude,
        title: ngo.name,
        subtitle: `${ngo.region} · ${titleCase(ngo.verificationStatus)}`,
        detail: `Coverage radius ${ngo.coverageRadiusKm ?? 25} km`,
        radius: 9,
      });
    }
    if (ngo?.latitude != null && ngo?.longitude != null) {
      for (const category of shortageCategories) {
        rows.push({
          id: `shortage-${category}`,
          kind: 'shortage',
          latitude: Number(ngo.latitude) + 0.015,
          longitude: Number(ngo.longitude) + 0.015,
          title: `Resource gap · ${titleCase(category)}`,
          subtitle: `${stockByCategory[category] || 0} available vs ${demandByCategory[category] || 0} requested units`,
          detail: 'Increase inventory or coordinate with another verified NGO before approval.',
          radius: 9,
        });
      }
    }
    const seen = new Set();
    for (const assignment of (assignments.data || [])) {
      if (!['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'].includes(assignment.status)) continue;
      if (assignment.dropoff?.latitude == null || seen.has(assignment.assignmentId)) continue;
      seen.add(assignment.assignmentId);
      rows.push({
        id: assignment.assignmentId,
        kind: 'assignment',
        latitude: assignment.dropoff.latitude,
        longitude: assignment.dropoff.longitude,
        title: `${titleCase(assignment.category)} delivery`,
        subtitle: `${assignment.dropoff?.name || 'Dropoff'} · ${statusLabel(assignment.status)}`,
        detail: `Volunteer: ${assignment.volunteerName || assignment.volunteerId}`,
      });
    }
    return rows;
  }, [visibleRequests, shelters.data, volunteers.data, ngo, shortageCategories, stockByCategory, demandByCategory, assignments.data]);

  const selectedRequest = selected ? requests.find((request) => request.requestId === selected.id) : null;
  const loading = ngoLoading || pending.isLoading;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Live Relief Map"
        title="NGO response map"
        subtitle={ngo ? `Real-time operating picture for ${ngo.name}: AI-ranked requests, verified shelters, available volunteers, active deliveries, and resource gaps.` : 'Live operating picture across requests, shelters, volunteers, and stock gaps.'}
        actions={(
          <>
            <Link to="/ngo/requests" className="btn-primary">Review incoming requests <ArrowRight size={15} /></Link>
            <button type="button" className="btn-secondary" onClick={() => { pending.refetch(); shelters.refetch(); volunteers.refetch(); inventory.refetch(); assignments.refetch(); }}>Refresh map</button>
          </>
        )}
      />

      {ngoError && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load NGO profile: {ngoError.message}</div>}

      <div className="grid gap-4 sm:grid-cols-4">
        {[
          { label: 'Ranked requests', value: requests.length, icon: ClipboardList, tone: 'text-accent bg-orange-50' },
          { label: 'Verified shelters', value: (shelters.data || []).length, icon: Building2, tone: 'text-verified bg-emerald-50' },
          { label: 'Available volunteers', value: (volunteers.data || []).filter((item) => item.availability === 'AVAILABLE' && !item.isReserved).length, icon: Users, tone: 'text-blue-600 bg-blue-50' },
          { label: 'Resource gaps', value: shortageCategories.size, icon: Package, tone: 'text-rose-600 bg-rose-50' },
        ].map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="card flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
              <p className="mt-1.5 text-2xl font-extrabold text-navy">{loading ? '—' : value}</p>
            </div>
            <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone}`}><Icon size={18} /></span>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-slate-500">Request urgency</span>
          {URGENCY_FILTERS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setUrgency(value)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${urgency === value ? 'bg-navy text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'}`}
            >
              {value === 'ALL' ? 'All' : titleCase(value)}
            </button>
          ))}
        </div>
        <Link to="/ngo/volunteers" className="btn-ghost btn-xs font-bold">Volunteer directory <ArrowRight size={13} /></Link>
      </div>

      {loading && <div className="h-[540px] animate-pulse rounded-2xl border border-slate-200 bg-white" />}
      {!loading && (
        <div className="grid gap-6 xl:grid-cols-[1fr_330px]">
          <LiveReliefMap
            markers={markers}
            height="580px"
            onSelect={(marker) => setSelected(marker)}
            emptyMessage="No mapped requests, shelters, volunteers, or gaps yet."
          />

          <aside className="space-y-4">
            {selected ? (
              <div className="card space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="eyebrow">Selected pin</p>
                    <h2 className="mt-1 text-base font-extrabold text-navy">{selected.title}</h2>
                    <p className="mt-1 text-xs text-slate-500">{selected.subtitle}</p>
                  </div>
                  <button type="button" className="btn-ghost p-1.5" onClick={() => setSelected(null)} aria-label="Clear selected pin">×</button>
                </div>
                {selected.detail && <p className="rounded-xl bg-canvas p-3 text-xs leading-relaxed text-slate-600">{selected.detail}</p>}
                {selectedRequest && (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      <StatusBadge tone={urgencyTone(selectedRequest.urgency)} dot>{titleCase(selectedRequest.urgency)} urgency</StatusBadge>
                      <StatusBadge tone={priorityTone(selectedRequest.priorityScore)}>{priorityLabel(selectedRequest.priorityScore)} priority</StatusBadge>
                    </div>
                    <p className="text-sm leading-relaxed text-slate-600">{selectedRequest.description}</p>
                    <dl className="space-y-1.5 text-xs">
                      <div className="flex justify-between gap-2"><dt className="text-slate-500">Citizen</dt><dd className="font-semibold text-navy">{selectedRequest.citizenName || '—'}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-500">Contact</dt><dd className="font-semibold text-navy">{selectedRequest.contactPhone || '—'}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-500">Submitted</dt><dd className="font-semibold text-navy">{timeAgo(selectedRequest.createdAt)}</dd></div>
                    </dl>
                    <Link to="/ngo/requests" className="btn-primary w-full">Review & decide <ArrowRight size={14} /></Link>
                  </>
                )}
                {!selectedRequest && selected.kind === 'shortage' && (
                  <Link to="/ngo/inventory" className="btn-primary w-full">Restock inventory</Link>
                )}
                {!selectedRequest && selected.kind === 'volunteer' && (
                  <Link to="/ngo/volunteers" className="btn-secondary w-full">View volunteer directory</Link>
                )}
              </div>
            ) : (
              <div className="card">
                <p className="eyebrow">Map guide</p>
                <h2 className="mt-1 text-base font-extrabold text-navy">What you are looking at</h2>
                <div className="mt-3 space-y-3 text-xs leading-relaxed text-slate-600">
                  <p><strong className="text-navy">Orange pins</strong> are AI-ranked incoming requests waiting for human review.</p>
                  <p><strong className="text-navy">Green pins</strong> are admin-verified shelters/NGOs and your own organization.</p>
                  <p><strong className="text-navy">Blue pins</strong> are volunteers; grey-blue means busy or reserved.</p>
                  <p><strong className="text-navy">Rose pins</strong> flag inventory gaps where demand exceeds available stock.</p>
                </div>
                <p className="mt-4 rounded-xl bg-canvas p-3 text-[11px] leading-relaxed text-slate-500">Select any pin for detail. Use the map layer toggles to reduce clutter. Only verified public shelter fields are shown for other organizations.</p>
              </div>
            )}

            <div className="card">
              <h3 className="text-sm font-extrabold text-navy">Unmapped requests</h3>
              <p className="mt-1 text-xs text-slate-500">{requests.length - visibleRequests.filter((request) => request.latitude != null && request.longitude != null).length} request(s) without coordinates or hidden by urgency filter.</p>
              <Link to="/ngo/requests" className="btn-secondary mt-3 w-full">Open request queue</Link>
            </div>
          </aside>
        </div>
      )}

      {ngo?.latitude != null && (
        <p className="flex items-center gap-1.5 text-[11px] text-slate-400"><MapPin size={12} /> Active organization: {ngo.name} · {ngo.region} · coverage {ngo.coverageRadiusKm ?? 25} km</p>
      )}
    </div>
  );
}

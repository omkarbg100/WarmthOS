import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight, CheckCircle2, ClipboardList, Clock3, Package, ShieldCheck, Truck, Users,
} from 'lucide-react';
import { api } from '../../config/api';
import { useActiveNgo } from '../../hooks/useActiveNgo';
import { formatTime, priorityLabel, priorityTone, statusLabel, statusTone, titleCase, timeAgo, urgencyTone } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatCard from '../../components/portal/StatCard';
import StatusBadge from '../../components/portal/StatusBadge';
import EmptyState from '../../components/portal/EmptyState';
import LiveReliefMap from '../../components/portal/LiveReliefMap';

export default function NgoDashboard() {
  const { ngoId, ngo, ngos, isLoading: ngoLoading, error: ngoError, refetch } = useActiveNgo();

  const inventory = useQuery({
    queryKey: ['inv', ngoId],
    queryFn: async () => (await api.get(`/relief/inventory/${ngoId}`)).data.items || [],
    enabled: Boolean(ngoId),
  });
  const assignments = useQuery({
    queryKey: ['assignments', 'ngo', ngoId],
    queryFn: async () => (await api.get('/relief/assignments', { params: { ngoId } })).data.assignments || [],
    enabled: Boolean(ngoId),
  });
  const pending = useQuery({
    queryKey: ['ngo-requests', ngoId],
    queryFn: async () => {
      const recs = (await api.get('/relief/recommendations', { params: { ngoId } })).data.recommendations || [];
      return Promise.all(recs.slice(0, 6).map(async (rec) => {
        try {
          return (await api.get(`/relief/requests/${rec.requestId}`)).data.request;
        } catch {
          return null;
        }
      }));
    },
    enabled: Boolean(ngoId),
  });
  const volunteers = useQuery({
    queryKey: ['volunteers', ngo?.region],
    queryFn: async () => (await api.get('/auth/volunteers', { params: { region: ngo?.region, availability: 'AVAILABLE' } })).data.volunteers || [],
    enabled: Boolean(ngoId && ngo?.region),
  });

  const header = (
    <PageHeader
      eyebrow="NGO Operations"
      title={ngo ? ngo.name : 'NGO overview'}
      subtitle={ngo
        ? `${ngo.region || 'Region not set'} · ${ngo.ngoId} · Human-in-the-loop relief coordination for your active organization.`
        : 'Register or link an NGO profile to start coordinating relief requests, stock, and volunteers.'}
      actions={(
        <>
          <button type="button" className="btn-secondary" onClick={() => refetch()}>Refresh</button>
          <Link to="/ngo/requests" className="btn-primary">Review requests <ArrowRight size={15} /></Link>
        </>
      )}
    />
  );

  if (ngoLoading) {
    return (
      <div className="space-y-6">
        {header}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((key) => <div key={key} className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white" />)}
        </div>
      </div>
    );
  }

  if (ngoError) {
    return (
      <div className="space-y-6">
        {header}
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          Could not load NGO profiles: {ngoError.message}
          <button type="button" className="ml-2 font-semibold underline" onClick={() => refetch()}>Try again</button>
        </div>
      </div>
    );
  }

  if (!ngos.length) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState
          icon={ShieldCheck}
          title="No organization profile yet"
          description="Register your NGO with its region, service categories, and coverage area. A system administrator will verify it before bundles can be opened for volunteer claim."
          action={<Link to="/ngo/settings" className="btn-primary">Register your NGO</Link>}
        />
      </div>
    );
  }

  const items = inventory.data || [];
  const availableStock = items.reduce((sum, item) => sum + Number(item.availableQuantity || 0), 0);
  const reservedStock = items.reduce((sum, item) => sum + Number(item.reservedQuantity || 0), 0);
  const lowStock = items.filter((item) => Number(item.availableQuantity || 0) <= 5);
  const allAssignments = assignments.data || [];
  const activeAssignments = allAssignments.filter((item) => ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'].includes(item.status));
  const pendingRequests = (pending.data || []).filter(Boolean);
  const availableVolunteers = volunteers.data || [];
  const verified = ngo?.verificationStatus === 'VERIFIED';

  const markers = [
    ...pendingRequests.filter((request) => request.latitude != null && request.longitude != null).map((request) => ({
      id: request.requestId,
      kind: 'request',
      latitude: request.latitude,
      longitude: request.longitude,
      title: `${titleCase(request.assistanceType)} · ${request.quantity} units`,
      subtitle: `${request.region} · ${titleCase(request.urgency)} urgency`,
      detail: `Priority ${request.priorityScore ?? '—'} · ${timeAgo(request.createdAt)}`,
      radius: request.urgency === 'CRITICAL' ? 10 : 8,
    })),
    ...(ngo?.latitude != null && ngo?.longitude != null ? [{
      id: ngo.ngoId,
      kind: 'ngo',
      latitude: ngo.latitude,
      longitude: ngo.longitude,
      title: ngo.name,
      subtitle: `${ngo.region} · ${titleCase(ngo.verificationStatus)}`,
      radius: 9,
    }] : []),
  ];

  return (
    <div className="space-y-6">
      {header}

      {ngo && !verified && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <ShieldCheck size={18} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-bold">Verification is {titleCase(ngo.verificationStatus)}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-amber-800">
                {ngo.verificationStatus === 'PENDING'
                  ? 'You can prepare inventory now. Opening bundles for volunteer claim and some dispatch actions require admin verification.'
                  : `Rejected${ngo.rejectionReason ? `: ${ngo.rejectionReason}` : ''}. Update your organization profile or register a new NGO profile.`}
              </p>
            </div>
          </div>
          <Link to="/ngo/settings" className="btn-secondary shrink-0">Organization settings</Link>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Pending review" value={pendingRequests.length} icon={ClipboardList} tone="accent" hint="AI-recommended requests waiting for your human decision." loading={pending.isLoading} />
        <StatCard label="Available stock" value={availableStock} icon={Package} tone="success" hint={`${reservedStock} units reserved across ${items.length} tracked items.`} loading={inventory.isLoading} />
        <StatCard label="Active dispatches" value={activeAssignments.length} icon={Truck} tone="info" hint={`${allAssignments.length} total assignments in your NGO scope.`} loading={assignments.isLoading} />
        <StatCard label="Available volunteers" value={availableVolunteers.length} icon={Users} tone="indigo" hint={ngo?.region ? `Available now in ${ngo.region}.` : 'Volunteer coverage by region.'} loading={volunteers.isLoading} />
      </div>

      {lowStock.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-200 bg-orange-50 p-4">
          <div className="flex items-center gap-2.5 text-sm text-orange-900">
            <Package size={17} />
            <span><strong>{lowStock.length} item{lowStock.length === 1 ? '' : 's'}</strong> at or below 5 available units: {lowStock.map((item) => `${titleCase(item.category)} (${item.availableQuantity})`).join(', ')}</span>
          </div>
          <Link to="/ngo/inventory" className="btn-secondary shrink-0">Restock inventory</Link>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.35fr_1fr]">
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-extrabold text-navy">Requests needing review</h2>
              <p className="text-xs text-slate-500">Recommendations where {ngo?.name || 'your NGO'} is an AI-ranked responder.</p>
            </div>
            <Link to="/ngo/requests" className="btn-ghost text-xs font-bold">View queue <ArrowRight size={14} /></Link>
          </div>

          {pending.isLoading && <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
          {!pending.isLoading && pendingRequests.length === 0 && (
            <EmptyState icon={CheckCircle2} title="Queue is clear" description="No pending requests are currently routed to your NGO for review." />
          )}
          {!pending.isLoading && pendingRequests.length > 0 && (
            <div className="space-y-3">
              {pendingRequests.slice(0, 4).map((request) => (
                <Link key={request.requestId} to="/ngo/requests" className="card group flex items-center gap-4 transition hover:border-orange-200 hover:shadow-md">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-accent">
                    <ClipboardList size={19} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-bold text-navy">{titleCase(request.assistanceType)} · {request.quantity} units</p>
                      <StatusBadge tone={urgencyTone(request.urgency)}>{titleCase(request.urgency)}</StatusBadge>
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-500">{request.region} · {request.citizenName || 'Citizen'} · {timeAgo(request.createdAt)}</p>
                  </div>
                  <div className="hidden shrink-0 text-right sm:block">
                    <StatusBadge tone={priorityTone(request.priorityScore)}>{priorityLabel(request.priorityScore)} priority</StatusBadge>
                    <p className="mt-1 text-[11px] text-slate-400">Score {request.priorityScore ?? '—'}</p>
                  </div>
                  <ArrowRight size={16} className="shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-accent" />
                </Link>
              ))}
            </div>
          )}

          <div className="card">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-navy">Active deliveries</h2>
                <p className="text-xs text-slate-500">Assignments currently assigned, picked up, or in transit.</p>
              </div>
              <Link to="/ngo/assignments" className="btn-ghost btn-xs font-bold">All assignments</Link>
            </div>
            {assignments.isLoading && <div className="h-24 animate-pulse rounded-xl bg-slate-50" />}
            {!assignments.isLoading && activeAssignments.length === 0 && <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-sm text-slate-400">No active deliveries. Approved requests will appear here.</p>}
            {!assignments.isLoading && activeAssignments.length > 0 && (
              <div className="space-y-2.5">
                {activeAssignments.slice(0, 5).map((item) => (
                  <div key={item.assignmentId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-canvas/60 px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-navy">{titleCase(item.category)} · {item.quantity} units</p>
                      <p className="truncate text-xs text-slate-500">{item.volunteerName || item.volunteerId} → {item.dropoff?.name || 'Dropoff'}</p>
                    </div>
                    <StatusBadge tone={statusTone(item.status)}>{statusLabel(item.status)}</StatusBadge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="space-y-4">
          <LiveReliefMap
            markers={markers}
            height="340px"
            emptyMessage="Pending requests with coordinates and your NGO will appear here."
          />
          <div className="card space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-extrabold text-navy">Organization snapshot</h2>
              <StatusBadge tone={verified ? 'success' : 'warning'} dot>{titleCase(ngo?.verificationStatus || 'PENDING')}</StatusBadge>
            </div>
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Region</dt><dd className="font-semibold text-navy">{ngo?.region || '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Coverage radius</dt><dd className="font-semibold text-navy">{ngo?.coverageRadiusKm ?? 25} km</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Service categories</dt><dd className="max-w-[60%] text-right font-semibold text-navy">{(ngo?.categories || []).map(titleCase).join(', ') || 'Not set'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Last updated</dt><dd className="font-semibold text-navy">{formatTime(ngo?.updatedAt)}</dd></div>
            </dl>
            <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
              <Link to="/ngo/map" className="btn-secondary btn-xs">Open live map</Link>
              <Link to="/ngo/settings" className="btn-secondary btn-xs">Edit organization</Link>
            </div>
          </div>
          <div className="card">
            <h2 className="text-base font-extrabold text-navy">Next best actions</h2>
            <div className="mt-3 space-y-2">
              {[
                { to: '/ngo/requests', label: 'Review incoming requests', icon: Clock3, hint: `${pendingRequests.length} waiting` },
                { to: '/ngo/blanket-run', label: 'Monitor Blanket Run', icon: Package, hint: 'Live board' },
                { to: '/ngo/volunteers', label: 'Find available volunteers', icon: Users, hint: `${availableVolunteers.length} available` },
              ].map(({ to, label, icon: Icon, hint }) => (
                <Link key={to} to={to} className="flex items-center gap-3 rounded-xl px-2 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-navy">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-canvas text-slate-500"><Icon size={15} /></span>
                  <span className="flex-1">{label}</span>
                  <span className="text-[11px] font-medium text-slate-400">{hint}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

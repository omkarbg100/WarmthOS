import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Activity, AlertTriangle, ArrowRight, Building2, CheckCircle2, ClipboardCheck, Clock3,
  Package, ShieldCheck, Truck, Users,
} from 'lucide-react';
import { api } from '../../config/api';
import { formatTime, priorityLabel, priorityTone, statusLabel, statusTone, timeAgo, titleCase, urgencyTone } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatCard from '../../components/portal/StatCard';
import StatusBadge from '../../components/portal/StatusBadge';
import EmptyState from '../../components/portal/EmptyState';
import LiveReliefMap from '../../components/portal/LiveReliefMap';

export default function AdminDashboard() {
  const overview = useQuery({
    queryKey: ['overview'],
    queryFn: async () => (await api.get('/admin/operations/overview')).data,
    refetchInterval: 30000,
  });
  const intelligence = useQuery({
    queryKey: ['intelligence'],
    queryFn: async () => (await api.get('/admin/intelligence')).data,
    refetchInterval: 60000,
  });
  const pending = useQuery({
    queryKey: ['admin-requests'],
    queryFn: async () => (await api.get('/admin/recommendations/pending')).data.requests || [],
    refetchInterval: 30000,
  });
  const pendingNgos = useQuery({
    queryKey: ['ngos', 'PENDING'],
    queryFn: async () => (await api.get('/admin/ngos/pending')).data.ngos || [],
    refetchInterval: 60000,
  });

  const data = overview.data || {};
  const requests = pending.data || [];
  const ngos = pendingNgos.data || [];
  const intel = intelligence.data;

  const markers = useMemo(() => {
    const list = [];
    (intel?.ngos || []).forEach((ngo) => {
      if (Number.isFinite(Number(ngo.latitude)) && Number.isFinite(Number(ngo.longitude))) {
        list.push({
          id: ngo.ngoId,
          kind: ngo.verificationStatus === 'VERIFIED' ? 'ngo' : 'shortage',
          latitude: Number(ngo.latitude),
          longitude: Number(ngo.longitude),
          title: ngo.name,
          subtitle: `${ngo.region || 'No region'} · ${titleCase(ngo.verificationStatus || 'PENDING')} NGO`,
          detail: `${(ngo.categories || []).map(titleCase).join(', ') || 'No categories listed'} · coverage ${ngo.coverageRadiusKm ?? 25} km`,
        });
      }
    });
    (intel?.requests || []).forEach((request) => {
      if (!['PENDING_APPROVAL', 'OPEN_FOR_CLAIM'].includes(request.status)) return;
      if (Number.isFinite(Number(request.latitude)) && Number.isFinite(Number(request.longitude))) {
        list.push({
          id: request.requestId,
          kind: 'request',
          latitude: Number(request.latitude),
          longitude: Number(request.longitude),
          title: `${titleCase(request.assistanceType)} · ${titleCase(request.urgency)}`,
          subtitle: `${request.region || 'Unknown region'} · ${statusLabel(request.status)}`,
          detail: `${request.quantity} units · priority ${request.priorityScore ?? '—'}`,
        });
      }
    });
    return list;
  }, [intel]);

  const activity = data.recentActivity || [];
  const deficits = data.regionalDeficits || [];
  const lowStock = data.lowStock || [];
  const busy = overview.isLoading || intelligence.isLoading;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Command Center"
        title="Platform operations overview"
        subtitle="Live coordination across every region, NGO, volunteer, and relief request. AI priority scores are advisory; every approval and dispatch below requires a human decision."
        actions={(
          <>
            <button type="button" className="btn-secondary" onClick={() => { overview.refetch(); intelligence.refetch(); pending.refetch(); pendingNgos.refetch(); }} disabled={overview.isFetching || intelligence.isFetching}>
              {overview.isFetching || intelligence.isFetching ? 'Refreshing…' : 'Refresh data'}
            </button>
            <Link to="/admin/approvals" className="btn-primary">Approval queue <ArrowRight size={15} /></Link>
          </>
        )}
      />

      {overview.error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load operations overview: {overview.error.message}</div>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Pending approvals" value={data.pending ?? 0} icon={Clock3} tone="accent" hint="Requests waiting for human review before dispatch." loading={busy} />
        <StatCard label="Active deliveries" value={(data.assigned ?? 0) + (data.inTransit ?? 0)} icon={Truck} tone="info" hint={`${data.openForClaim ?? 0} bundle(s) open for volunteer claim.`} loading={busy} />
        <StatCard label="Delivered" value={data.delivered ?? 0} icon={CheckCircle2} tone="success" hint="Human-approved dispatches completed." loading={busy} />
        <StatCard label="NGO network" value={data.verifiedNgos ?? 0} icon={ShieldCheck} tone="success" hint={`${data.pendingNgos ?? 0} organization(s) awaiting verification.`} loading={busy} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className={`card border-l-4 ${requests.length > 0 ? 'border-l-accent' : 'border-l-verified'}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="eyebrow">Human decisions needed</p>
              <h2 className="mt-1 text-lg font-extrabold text-navy">{requests.length} request{requests.length === 1 ? '' : 's'} in the approval queue</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">Review AI recommendations, validate stock and volunteer availability, then approve, assign manually, open for claim, or reject.</p>
            </div>
            <ClipboardCheck size={22} className="shrink-0 text-accent" />
          </div>
          {requests.length > 0 && (
            <div className="mt-4 space-y-2">
              {requests.slice(0, 3).map((request) => (
                <Link key={request.requestId} to="/admin/approvals" className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-canvas/60 px-3 py-2.5 transition hover:border-accent/50 hover:bg-orange-50/40">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-navy">{titleCase(request.assistanceType)} · {request.quantity} units · {request.region}</p>
                    <p className="text-[11px] text-slate-500">Priority {request.priorityScore ?? '—'} · {timeAgo(request.createdAt)} · {titleCase(request.urgency)} urgency</p>
                  </div>
                  <StatusBadge tone={urgencyTone(request.urgency)}>{titleCase(request.urgency)}</StatusBadge>
                </Link>
              ))}
            </div>
          )}
          <Link to="/admin/approvals" className="btn-primary mt-4 w-full sm:w-auto">Open approval queue <ArrowRight size={14} /></Link>
        </div>

        <div className={`card border-l-4 ${ngos.length > 0 ? 'border-l-accent' : 'border-l-verified'}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="eyebrow">Network onboarding</p>
              <h2 className="mt-1 text-lg font-extrabold text-navy">{ngos.length} NGO verification{ngos.length === 1 ? '' : 's'} pending</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">Check registration details and uploaded documents before granting verified status. Only admin-verified shelters appear on public maps.</p>
            </div>
            <Building2 size={22} className="shrink-0 text-verified" />
          </div>
          {ngos.length > 0 && (
            <div className="mt-4 space-y-2">
              {ngos.slice(0, 3).map((ngo) => (
                <div key={ngo.ngoId} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-canvas/60 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-navy">{ngo.name}</p>
                    <p className="text-[11px] text-slate-500">{ngo.region || 'No region'} · {timeAgo(ngo.createdAt)} · {(ngo.documents || []).length} document(s)</p>
                  </div>
                  <StatusBadge tone="warning">Pending</StatusBadge>
                </div>
              ))}
            </div>
          )}
          <Link to="/admin/ngos" className="btn-secondary mt-4 w-full sm:w-auto">Review NGO verification <ArrowRight size={14} /></Link>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-panel">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-base font-extrabold text-navy">Live relief map</h2>
              <p className="mt-0.5 text-xs text-slate-500">NGO locations and requests pending human review. Full layered view is in Regional Intelligence.</p>
            </div>
            <Link to="/admin/intelligence" className="btn-secondary btn-xs">Full intelligence map <ArrowRight size={13} /></Link>
          </div>
          <div className="p-4">
            <LiveReliefMap
              markers={markers}
              height="340px"
              emptyMessage={intelligence.isLoading ? 'Loading operational map…' : 'No mapped NGOs or pending requests yet.'}
            />
          </div>
        </div>

        <aside className="card">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><MoreActivity /> Recent human & platform activity</h2>
          <p className="mt-1 text-xs text-slate-500">Latest audit-logged actions across roles.</p>
          <div className="mt-4 space-y-3">
            {activity.length === 0 && <EmptyState icon={Activity} title="No recorded activity yet" description="Approvals, role changes, and verifications will appear here." />}
            {activity.slice(0, 7).map((entry) => (
              <div key={entry.auditId} className="flex items-start gap-3 rounded-xl border border-slate-100 bg-canvas/50 p-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-accent shadow-sm"><Activity size={13} /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-navy">{titleCase(entry.action)}</p>
                  <p className="truncate text-[11px] text-slate-500">{entry.actorRole || 'SYSTEM'} · {entry.entityType || 'record'} {String(entry.entityId || '').slice(0, 18)}</p>
                  <p className="mt-0.5 text-[10px] text-slate-400">{formatTime(entry.createdAt)}</p>
                </div>
              </div>
            ))}
          </div>
          <Link to="/admin/audit" className="btn-secondary mt-4 w-full">Open audit logs</Link>
        </aside>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="table-shell">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><Package size={17} className="text-accent" /> Regional inventory health</h2>
              <p className="mt-0.5 text-xs text-slate-500">Lowest available stock first. Threshold ≤ {data.lowStockThreshold ?? 5} units per item.</p>
            </div>
            <StatusBadge tone={lowStock.length > 0 ? 'warning' : 'success'}>{data.lowStockCount ?? lowStock.length} low</StatusBadge>
          </div>
          <div className="overflow-x-auto">
            <table>
              <thead><tr><th>Region</th><th>Available</th><th>Reserved</th><th>NGOs</th><th>Status</th></tr></thead>
              <tbody>
                {deficits.map((row) => (
                  <tr key={row.region}>
                    <td className="font-semibold text-navy">{row.region}</td>
                    <td>{row.available}</td>
                    <td>{row.reserved}</td>
                    <td>{row.ngos}</td>
                    <td><StatusBadge tone={row.available <= (data.lowStockThreshold ?? 5) ? 'warning' : 'success'}>{row.available <= (data.lowStockThreshold ?? 5) ? 'Low stock' : 'Healthy'}</StatusBadge></td>
                  </tr>
                ))}
                {deficits.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-xs text-slate-400">{overview.isLoading ? 'Loading inventories…' : 'No regional inventory recorded yet.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="table-shell">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><AlertTriangle size={17} className="text-accent" /> Low-stock items</h2>
              <p className="mt-0.5 text-xs text-slate-500">Inventory records at or below threshold across NGOs.</p>
            </div>
            <Link to="/admin/analytics" className="text-xs font-bold text-accent hover:underline">Analytics</Link>
          </div>
          <div className="max-h-[340px] overflow-auto">
            <table>
              <thead><tr><th>Category</th><th>NGO</th><th>Region</th><th>Available</th></tr></thead>
              <tbody>
                {lowStock.map((item) => (
                  <tr key={`${item.ngoId}-${item.category}`}>
                    <td className="font-semibold text-navy">{titleCase(item.category)}</td>
                    <td className="font-mono text-[11px] text-slate-500">{item.ngoId}</td>
                    <td>{item.region || '—'}</td>
                    <td><StatusBadge tone="warning">{item.availableQuantity ?? 0}</StatusBadge></td>
                  </tr>
                ))}
                {lowStock.length === 0 && <tr><td colSpan={4} className="py-8 text-center text-xs text-slate-400">{overview.isLoading ? 'Loading inventory…' : 'No low-stock items right now.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="table-shell">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-extrabold text-navy">Recent requests across all states</h2>
            <p className="mt-0.5 text-xs text-slate-500">Latest submissions and status changes. Priority scores are model advice, not approval.</p>
          </div>
          <div className="flex gap-2">
            <Link to="/admin/users" className="btn-secondary btn-xs"><Users size={13} /> Users</Link>
            <Link to="/admin/system" className="btn-secondary btn-xs"><Activity size={13} /> System health</Link>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table>
            <thead><tr><th>Request</th><th>Region</th><th>Assistance</th><th>Urgency</th><th>Priority</th><th>Status</th><th>Submitted</th></tr></thead>
            <tbody>
              {(data.recentRequests || []).map((request) => (
                <tr key={request.requestId}>
                  <td className="font-mono text-[11px] font-semibold text-navy">{request.requestId.slice(0, 16)}…</td>
                  <td>{request.region || '—'}</td>
                  <td className="font-semibold text-navy">{titleCase(request.assistanceType)}</td>
                  <td><StatusBadge tone={urgencyTone(request.urgency)}>{titleCase(request.urgency)}</StatusBadge></td>
                  <td><StatusBadge tone={priorityTone(request.priorityScore)}>{request.priorityScore != null ? `${priorityLabel(request.priorityScore)} · ${request.priorityScore}` : 'Unscored'}</StatusBadge></td>
                  <td><StatusBadge tone={statusTone(request.status)} dot>{statusLabel(request.status)}</StatusBadge></td>
                  <td className="whitespace-nowrap text-xs text-slate-500">{timeAgo(request.createdAt)}</td>
                </tr>
              ))}
              {(data.recentRequests || []).length === 0 && <tr><td colSpan={7} className="py-8 text-center text-xs text-slate-400">{overview.isLoading ? 'Loading recent requests…' : 'No requests submitted yet.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function MoreActivity() {
  return <Activity size={17} className="text-accent" />;
}

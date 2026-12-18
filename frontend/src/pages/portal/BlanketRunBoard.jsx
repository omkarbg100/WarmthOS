import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, Boxes, CheckCircle2, Clock3, HandHeart, MapPin, Package, RefreshCw, Truck,
} from 'lucide-react';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { CATEGORIES, REGIONS, formatTime, priorityLabel, priorityTone, statusLabel, statusTone, timeAgo, titleCase, urgencyTone } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatCard from '../../components/portal/StatCard';
import StatusBadge from '../../components/portal/StatusBadge';
import Tabs from '../../components/portal/Tabs';
import EmptyState from '../../components/portal/EmptyState';

const CLAIM_BLOCK_MESSAGES = {
  VOLUNTEER_PROFILE_REQUIRED: 'Complete your volunteer profile before claiming a bundle.',
  VOLUNTEER_NOT_AVAILABLE: 'Set your availability to Available to claim a bundle.',
  VOLUNTEER_ALREADY_ASSIGNED: 'Finish or cancel your active assignment before claiming another bundle.',
};

function EmptyRow({ colSpan, children }) {
  return <tr><td colSpan={colSpan} className="py-8 text-center text-sm text-slate-400">{children}</td></tr>;
}

export default function BlanketRunBoard() {
  const { user } = useAuth();
  const isVolunteer = user?.role === 'VOLUNTEER';
  const qc = useQueryClient();
  const [region, setRegion] = useState('');
  const [category, setCategory] = useState('');
  const [tab, setTab] = useState(isVolunteer ? 'open' : 'open');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const board = useQuery({
    queryKey: ['board', region, category],
    queryFn: async () => (await api.get('/relief/blanket-run', { params: { ...(region ? { region } : {}), ...(category ? { category } : {}) } })).data,
    refetchInterval: 15000,
  });

  const data = board.data;
  const summary = data?.summary || {};
  const openNeeds = data?.openNeeds || [];
  const claimedPickups = data?.claimedPickups || [];
  const pendingDemand = data?.pendingDemand || [];
  const stock = data?.stock || [];
  const myPickups = claimedPickups.filter((item) => item.mine);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['board'] });
    qc.invalidateQueries({ queryKey: ['assignments'] });
    qc.invalidateQueries({ queryKey: ['notifications'] });
    qc.invalidateQueries({ queryKey: ['ngo-requests'] });
    qc.invalidateQueries({ queryKey: ['admin-requests'] });
    qc.invalidateQueries({ queryKey: ['intelligence'] });
    qc.invalidateQueries({ queryKey: ['overview'] });
  };

  const claim = useMutation({
    mutationFn: async (requestId) => (await api.post(`/relief/blanket-run/${requestId}/claim`)).data,
    onSuccess: (result) => {
      setNotice(`Bundle claimed. Assignment ${result.assignment?.assignmentId || ''} was created — open My Assignments to progress it.`);
      setError('');
      invalidate();
    },
    onError: (err) => { setError(err.message); setNotice(''); },
  });

  const withdraw = useMutation({
    mutationFn: async (requestId) => (await api.post(`/relief/blanket-run/${requestId}/withdraw`)).data,
    onSuccess: () => {
      setNotice('Open bundle withdrawn. Reserved stock was released and the request returned to pending approval.');
      setError('');
      invalidate();
    },
    onError: (err) => { setError(err.message); setNotice(''); },
  });

  const tabs = useMemo(() => {
    if (isVolunteer) {
      return [
        { key: 'open', label: 'Open tasks', count: openNeeds.length },
        { key: 'mine', label: 'My active pickups', count: myPickups.length },
      ];
    }
    return [
      { key: 'open', label: 'Open for claim', count: openNeeds.length },
      { key: 'progress', label: 'In progress', count: claimedPickups.length },
      { key: 'demand', label: 'Pending demand', count: pendingDemand.length },
      { key: 'stock', label: 'Stock by region', count: stock.length },
    ];
  }, [isVolunteer, openNeeds.length, myPickups.length, claimedPickups.length, pendingDemand.length, stock.length]);

  const header = (
    <PageHeader
      eyebrow={isVolunteer ? 'Blanket Run · Volunteer' : 'Blanket Run · Live board'}
      title={isVolunteer ? 'Available tasks' : 'Blanket Run live board'}
      subtitle={isVolunteer
        ? 'Pre-approved relief bundles open for volunteer claim. Claiming reserves stock and creates your assignment; you then progress pickup and delivery.'
        : 'A live, shared view of open bundles, active pickups, pending demand, and regional stock health. Reserved stock is held atomically by the backend.'}
      actions={(
        <>
          {isVolunteer && <Link to="/volunteer/assignments" className="btn-secondary">My assignments</Link>}
          {isVolunteer && <Link to="/volunteer/map" className="btn-secondary">Delivery map</Link>}
          <button type="button" className="btn-secondary" onClick={() => board.refetch()} disabled={board.isFetching}>
            <RefreshCw size={14} className={board.isFetching ? 'animate-spin' : ''} /> {board.isFetching ? 'Refreshing…' : 'Refresh board'}
          </button>
        </>
      )}
    />
  );

  const blockedReason = data?.viewer?.claimBlockedReason;
  const canClaim = Boolean(data?.viewer?.canClaim);
  const staleCount = summary.staleCount ?? 0;

  return (
    <div className="space-y-6">
      {header}

      {notice && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
          <span className="flex items-start gap-2"><CheckCircle2 size={17} className="mt-0.5 shrink-0" /> {notice}</span>
          {isVolunteer && <Link to="/volunteer/assignments" className="btn-success btn-xs shrink-0">Open My Assignments <ArrowRight size={13} /></Link>}
        </div>
      )}
      {error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>}
      {board.error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          Could not load the board: {board.error.message}
          <button type="button" className="ml-2 font-semibold underline" onClick={() => board.refetch()}>Try again</button>
        </div>
      )}

      {isVolunteer && !canClaim && data && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            <p><strong>Claiming is currently unavailable.</strong> {CLAIM_BLOCK_MESSAGES[blockedReason] || 'Check your volunteer profile and availability before claiming.'}</p>
          </div>
          <Link to="/volunteer/profile" className="btn-secondary shrink-0">Update volunteer profile</Link>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Open bundles" value={summary.openNeeds ?? openNeeds.length} icon={Package} tone="accent" hint={`${summary.openQuantity ?? 0} units waiting for a volunteer.`} loading={board.isLoading} />
        {isVolunteer ? (
          <>
            <StatCard label="My active pickups" value={myPickups.length} icon={Truck} tone="info" hint="Assignments you claimed or received." loading={board.isLoading} />
            <StatCard label="Pending requests" value={summary.pendingNeeds ?? pendingDemand.reduce((sum, item) => sum + Number(item.pendingCount || 0), 0)} icon={Clock3} tone="slate" hint="Awaiting NGO/admin review before opening." loading={board.isLoading} />
            <StatCard label="Network stock available" value={summary.stockAvailable ?? 0} icon={Boxes} tone="success" hint={`${summary.stockReserved ?? 0} units currently reserved.`} loading={board.isLoading} />
          </>
        ) : (
          <>
            <StatCard label="Available stock" value={summary.stockAvailable ?? 0} icon={Boxes} tone="success" hint={`${summary.stockReserved ?? 0} units reserved across the network.`} loading={board.isLoading} />
            <StatCard label="Active pickups" value={summary.activePickups ?? 0} icon={Truck} tone="info" hint={`${summary.atRiskPickups ?? 0} at risk of stalled progress.`} loading={board.isLoading} />
            <StatCard label="Board signals" value={staleCount} icon={AlertTriangle} tone={staleCount ? 'danger' : 'slate'} hint={`Stale threshold ${data?.thresholds?.boardStaleMinutes ?? 15} min · at-risk ${data?.thresholds?.assignmentAtRiskMinutes ?? 30} min.`} loading={board.isLoading} />
          </>
        )}
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <Tabs tabs={tabs} value={tab} onChange={setTab} className="border-0 shadow-none" />
        <div className="flex flex-col gap-2 sm:flex-row">
          <select className="input sm:w-40" value={region} onChange={(event) => setRegion(event.target.value)} aria-label="Filter board by region">
            <option value="">All regions</option>
            {REGIONS.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <select className="input sm:w-40" value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter board by category">
            <option value="">All categories</option>
            {CATEGORIES.map((item) => <option key={item} value={item}>{titleCase(item)}</option>)}
          </select>
        </div>
      </div>

      {data && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-verified" /> Live as of {formatTime(data.generatedAt)}</span>
          <span>Filters: {data.filters?.region === 'all' ? 'all regions' : data.filters?.region} · {data.filters?.category === 'all' ? 'all categories' : titleCase(data.filters?.category)}</span>
          <span>· Auto-refreshes every 15s</span>
        </p>
      )}

      {board.isLoading && <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />}

      {!board.isLoading && !board.error && (
        <>
          {tab === 'open' && (
            <>
              {openNeeds.length === 0 ? (
                <EmptyState icon={Package} title="No open bundles in this view" description="NGOs and admins can open AI-recommended, stock-validated requests here for volunteers to claim." />
              ) : (
                <div className="grid gap-4 xl:grid-cols-2">
                  {openNeeds.map((item) => {
                    const itemCanClaim = isVolunteer && canClaim && item.canClaim !== false;
                    return (
                      <article key={item.requestId} className={`card flex flex-col gap-4 ${item.stale ? 'border-orange-200' : ''}`}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <StatusBadge tone={urgencyTone(item.urgency)} dot>{titleCase(item.urgency || 'MEDIUM')} urgency</StatusBadge>
                              {item.priorityScore != null && <StatusBadge tone={priorityTone(item.priorityScore)}>{priorityLabel(item.priorityScore)} · {item.priorityScore}</StatusBadge>}
                              {item.stale && <StatusBadge tone="warning">Stale</StatusBadge>}
                            </div>
                            <h2 className="mt-2.5 text-lg font-extrabold text-navy">{titleCase(item.assistanceType)} bundle · {item.quantity} units</h2>
                            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                              <span className="inline-flex items-center gap-1"><MapPin size={12} /> {item.region || 'Region not set'}</span>
                              <span>·</span>
                              <span>Pickup: {item.pickupArea || item.ngo?.region || '—'}</span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1"><Clock3 size={12} /> opened {item.ageMinutes != null ? `${item.ageMinutes}m ago` : timeAgo(item.openedAt)}</span>
                            </p>
                          </div>
                          <span className="hidden shrink-0 rounded-xl bg-canvas px-3 py-2 font-mono text-[10px] text-slate-500 sm:block">{item.requestId.slice(0, 14)}…</span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-canvas/70 p-3">
                          <div className="text-xs text-slate-600">
                            <span className="font-semibold text-navy">Holding NGO:</span> {item.ngo?.name || 'NGO'} <span className="text-slate-400">· {item.ngo?.region || item.region}</span>
                          </div>
                          {isVolunteer ? (
                            <button
                              type="button"
                              className="btn-primary btn-xs"
                              disabled={!itemCanClaim || claim.isPending}
                              title={!canClaim ? (CLAIM_BLOCK_MESSAGES[blockedReason] || 'Claiming unavailable') : undefined}
                              onClick={() => claim.mutate(item.requestId)}
                            >
                              <HandHeart size={14} /> {claim.isPending && claim.variables === item.requestId ? 'Claiming…' : 'Claim bundle'}
                            </button>
                          ) : (
                            item.canWithdraw ? (
                              <button
                                type="button"
                                className="btn-danger btn-xs"
                                disabled={withdraw.isPending}
                                onClick={() => { if (window.confirm('Withdraw this open bundle? Reserved stock will be released.')) withdraw.mutate(item.requestId); }}
                              >
                                {withdraw.isPending && withdraw.variables === item.requestId ? 'Withdrawing…' : 'Withdraw bundle'}
                              </button>
                            ) : (
                              <StatusBadge tone="slate">Held by another NGO</StatusBadge>
                            )
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === 'mine' && (
            <>
              {myPickups.length === 0 ? (
                <EmptyState icon={Truck} title="No active pickups" description="Claim an open task or wait for an NGO to approve an assignment for you. Active work will show here." action={<button type="button" className="btn-primary" onClick={() => setTab('open')}>Browse open tasks</button>} />
              ) : (
                <div className="table-shell">
                  <table>
                    <thead><tr><th>Bundle</th><th>Pickup → Dropoff</th><th>Status</th><th>Progress age</th><th>Action</th></tr></thead>
                    <tbody>
                      {myPickups.map((item) => (
                        <tr key={item.assignmentId}>
                          <td><p className="font-semibold text-navy">{titleCase(item.assistanceType)} · {item.quantity} units</p><p className="text-xs text-slate-500">{item.region} · {item.ngo?.name || 'NGO'}</p></td>
                          <td className="text-xs text-slate-600">{item.pickupArea || 'Pickup'} <ArrowRight size={11} className="mx-0.5 inline text-slate-400" /> {item.dropoffArea || item.region}</td>
                          <td><StatusBadge tone={statusTone(item.status)} dot>{statusLabel(item.status)}</StatusBadge></td>
                          <td className="text-xs text-slate-500">{item.ageMinutes != null ? `${item.ageMinutes} min since last progress` : '—'}</td>
                          <td><Link to="/volunteer/assignments" className="btn-secondary btn-xs">Manage delivery</Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {tab === 'progress' && (
            <div className="table-shell">
              <table>
                <thead><tr><th>Bundle</th><th>Route</th><th>Volunteer</th><th>NGO</th><th>Status</th><th>Progress</th></tr></thead>
                <tbody>
                  {claimedPickups.map((item) => (
                    <tr key={item.assignmentId} className={item.atRisk ? 'bg-rose-50/40' : ''}>
                      <td><p className="font-semibold text-navy">{titleCase(item.assistanceType)} · {item.quantity} units</p><p className="text-xs text-slate-500">{item.region} · {item.urgency ? titleCase(item.urgency) : '—'}</p></td>
                      <td className="text-xs text-slate-600">{item.pickupArea || 'Pickup'} <ArrowRight size={11} className="mx-0.5 inline text-slate-400" /> {item.dropoffArea || item.region}</td>
                      <td>
                        {item.volunteer ? <p className="text-sm text-navy">{item.volunteer.name}{item.mine ? ' (you)' : ''}</p> : <span className="text-xs text-slate-400">Protected</span>}
                        {item.atRisk && item.backup && (item.backup.suggestedVolunteer || item.backup.suggestedNgo) && (
                          <p className="mt-1 text-[11px] leading-relaxed text-rose-600">
                            Backup: {item.backup.suggestedVolunteer ? item.backup.suggestedVolunteer.name : '—'}
                            {item.backup.suggestedNgo ? ` · NGO ${item.backup.suggestedNgo.name}` : ''}
                          </p>
                        )}
                      </td>
                      <td className="text-xs text-slate-600">{item.ngo?.name || 'NGO'}</td>
                      <td><StatusBadge tone={statusTone(item.status)} dot>{statusLabel(item.status)}</StatusBadge></td>
                      <td>
                        {item.atRisk ? <StatusBadge tone="danger">At risk · {item.stalledMinutes ?? '—'}m</StatusBadge> : <span className="text-xs text-slate-500">{item.ageMinutes != null ? `${item.ageMinutes}m since progress` : '—'}</span>}
                        {item.stale && <div className="mt-1"><StatusBadge tone="warning">Stale</StatusBadge></div>}
                      </td>
                    </tr>
                  ))}
                  {claimedPickups.length === 0 && <EmptyRow colSpan={6}>No active pickups match these filters.</EmptyRow>}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'demand' && (
            <div className="table-shell">
              <table>
                <thead><tr><th>Region</th><th>Category</th><th>Pending requests</th><th>Requested units</th><th>Oldest request</th><th>Freshness</th></tr></thead>
                <tbody>
                  {pendingDemand.map((item) => (
                    <tr key={`${item.region}-${item.category}`}>
                      <td className="font-semibold text-navy">{item.region}</td>
                      <td>{titleCase(item.category)}</td>
                      <td>{item.pendingCount}</td>
                      <td>{item.requestedQuantity}</td>
                      <td className="text-xs text-slate-500">{formatTime(item.oldestRequestAt)}</td>
                      <td>{item.stale ? <StatusBadge tone="warning">Stale</StatusBadge> : <StatusBadge tone="success">Live</StatusBadge>}</td>
                    </tr>
                  ))}
                  {pendingDemand.length === 0 && <EmptyRow colSpan={6}>No pending demand matches these filters.</EmptyRow>}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'stock' && (
            <div className="table-shell">
              <table>
                <thead><tr><th>Region</th><th>Category</th><th>Available</th><th>Reserved</th><th>NGOs</th><th>Freshness</th></tr></thead>
                <tbody>
                  {stock.map((item) => (
                    <tr key={`${item.region}-${item.category}`}>
                      <td className="font-semibold text-navy">{item.region}</td>
                      <td>{titleCase(item.category)}</td>
                      <td><span className="font-bold text-navy">{item.available}</span> {item.lowStock && <StatusBadge tone="danger" className="ml-1">Low</StatusBadge>}</td>
                      <td>{item.reserved}</td>
                      <td>{item.ngoCount}</td>
                      <td>{item.stale ? <StatusBadge tone="warning">Stale</StatusBadge> : <StatusBadge tone="success">Live</StatusBadge>}</td>
                    </tr>
                  ))}
                  {stock.length === 0 && <EmptyRow colSpan={6}>No stock entries match these filters.</EmptyRow>}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

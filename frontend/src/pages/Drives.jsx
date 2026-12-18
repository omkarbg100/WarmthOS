import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HandHeart,
  Info,
  MapPin,
  Package,
  RefreshCw,
  Truck,
  Users,
} from 'lucide-react';
import { api } from '../config/api';
import { useAuth } from '../context/AuthContext';

const REGIONS = ['Delhi', 'Mumbai', 'Bengaluru', 'Chennai', 'Kolkata', 'Hyderabad', 'Pune', 'Jaipur'];
const CATEGORIES = ['BLANKETS', 'CLOTHES', 'FOOD', 'MEDICINES', 'SHELTER'];

const TONES = {
  slate: 'border-slate-700 bg-slate-800 text-slate-300',
  amber: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  rose: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  emerald: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  sky: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
};

const ICON_TONES = {
  slate: 'bg-slate-800 text-slate-300',
  amber: 'bg-amber-400/10 text-amber-300',
  rose: 'bg-rose-500/10 text-rose-300',
  emerald: 'bg-emerald-500/10 text-emerald-300',
  sky: 'bg-sky-500/10 text-sky-300',
};

function titleCase(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/(^|[\s_-])([a-z])/g, (_, prefix, letter) => `${prefix === '_' || prefix === '-' ? ' ' : prefix}${letter.toUpperCase()}`);
}

function formatAge(minutes) {
  if (minutes == null) return 'time unknown';
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m ago` : `${hours}h ago`;
}

function formatTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function urgencyTone(urgency) {
  if (urgency === 'CRITICAL') return 'rose';
  if (urgency === 'HIGH') return 'amber';
  return 'slate';
}

function pickupTone(status) {
  if (status === 'ASSIGNED') return 'sky';
  if (status === 'PICKED_UP') return 'amber';
  return 'emerald';
}

function refreshRelated(qc) {
  for (const queryKey of [['blanket-run'], ['assignments'], ['pending-reqs'], ['recs'], ['overview']]) {
    qc.invalidateQueries({ queryKey });
  }
}

function Badge({ tone = 'slate', icon: Icon, children }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${TONES[tone] || TONES.slate}`}>
      {Icon && <Icon size={12} />}
      {children}
    </span>
  );
}

function SummaryCard({ label, value, detail, icon: Icon, tone = 'slate' }) {
  return (
    <div className="card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm text-slate-400">{label}</div>
          <div className="mt-2 text-3xl font-bold">{value ?? 0}</div>
        </div>
        <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${ICON_TONES[tone] || ICON_TONES.slate}`}>
          <Icon size={19} />
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-400">{detail}</p>
    </div>
  );
}

function Section({ title, subtitle, count, children }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold">
            {title}
            {count !== undefined && <span className="ml-2 text-sm font-normal text-slate-400">({count})</span>}
          </h2>
          {subtitle && <p className="mt-1 text-sm text-slate-400">{subtitle}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function EmptyState({ children }) {
  return <div className="card text-sm text-slate-400">{children}</div>;
}

function viewerMessage(viewer) {
  if (!viewer) return 'Loading board access...';
  if (viewer.role === 'ADMIN') {
    return 'Admin view: open pending requests from Approvals, or withdraw an open bundle from this board.';
  }
  if (viewer.role === 'NGO') {
    return 'NGO view: you can withdraw open bundles owned by your verified NGO.';
  }
  if (viewer.role === 'VOLUNTEER') {
    if (viewer.canClaim) return 'Volunteer view: claim one open bundle at a time with atomic claim protection.';
    if (viewer.claimBlockedReason === 'VOLUNTEER_NOT_AVAILABLE') {
      return 'Set your availability to AVAILABLE before claiming an open bundle.';
    }
    return 'Complete your volunteer profile before claiming an open bundle.';
  }
  return 'Viewing the live relief board.';
}

function BackupItem({ title, icon: Icon, empty, lines }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
        <Icon size={14} />{title}
      </div>
      {empty ? (
        <p className="mt-2 text-sm text-slate-400">{empty}</p>
      ) : (
        <div className="mt-2 space-y-1 text-sm text-slate-200">
          {lines.map((line) => <p key={line}>{line}</p>)}
        </div>
      )}
    </div>
  );
}

function OpenNeedCard({ item, viewer, busy, claimPending, withdrawPending, onClaim, onWithdraw }) {
  return (
    <article className="card flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold">{titleCase(item.assistanceType)} · {item.region}</h3>
            <Badge tone={urgencyTone(item.urgency)}>{titleCase(item.urgency)} urgency</Badge>
            {item.stale && <Badge tone="rose" icon={Clock}>Stale signal</Badge>}
          </div>
          <p className="mt-1 text-sm text-slate-400">
            {item.quantity} units · Priority {item.priorityScore ?? '—'}
          </p>
        </div>
        <Badge tone="amber">OPEN FOR CLAIM</Badge>
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-xs uppercase tracking-wide text-slate-500">NGO</dt><dd className="mt-0.5 text-slate-200">{item.ngo?.name || 'NGO'}</dd></div>
        <div><dt className="text-xs uppercase tracking-wide text-slate-500">Pickup area</dt><dd className="mt-0.5 text-slate-200">{item.pickupArea || item.ngo?.region || '—'}</dd></div>
        <div><dt className="text-xs uppercase tracking-wide text-slate-500">Opened</dt><dd className="mt-0.5 text-slate-200">{formatTime(item.openedAt)} · {formatAge(item.ageMinutes)}</dd></div>
        <div><dt className="text-xs uppercase tracking-wide text-slate-500">Stock</dt><dd className="mt-0.5 text-emerald-300">Reserved for this bundle</dd></div>
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        {viewer?.canClaim && item.canClaim !== false && (
          <button type="button" className="btn-primary gap-2" disabled={busy} onClick={() => onClaim(item.requestId)}>
            <HandHeart size={15} />{claimPending ? 'Claiming...' : 'Claim bundle'}
          </button>
        )}
        {item.canWithdraw && (
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => onWithdraw(item.requestId)}>
            {withdrawPending ? 'Withdrawing...' : 'Withdraw open bundle'}
          </button>
        )}
        {!item.canWithdraw && !viewer?.canClaim && (
          <span className="text-xs text-slate-500">
            {viewer?.role === 'VOLUNTEER' ? 'Claiming is unavailable until your profile is ready.' : 'No action available for your role on this bundle.'}
          </span>
        )}
      </div>
    </article>
  );
}

function ClaimedPickupCard({ item }) {
  const backup = item.atRisk ? item.backup : null;
  const volunteerSuggestion = backup?.suggestedVolunteer;
  const ngoSuggestion = backup?.suggestedNgo;
  const volunteerLines = volunteerSuggestion
    ? [
      volunteerSuggestion.name,
      [volunteerSuggestion.region, volunteerSuggestion.distanceKm != null ? `${volunteerSuggestion.distanceKm} km away` : null].filter(Boolean).join(' · '),
    ].filter(Boolean)
    : [];
  const ngoLines = ngoSuggestion
    ? [
      ngoSuggestion.name,
      `${ngoSuggestion.availableQuantity} units available`,
      [ngoSuggestion.region, ngoSuggestion.distanceKm != null ? `${ngoSuggestion.distanceKm} km away` : null].filter(Boolean).join(' · '),
    ].filter(Boolean)
    : [];
  return (
    <article className="card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold">{titleCase(item.assistanceType)} · {item.region}</h3>
            <Badge tone={pickupTone(item.status)}>{titleCase(item.status)}</Badge>
            {item.urgency && <Badge tone={urgencyTone(item.urgency)}>{titleCase(item.urgency)} urgency</Badge>}
            {item.mine && <Badge tone="emerald">Your assignment</Badge>}
            {item.atRisk && <Badge tone="rose" icon={AlertTriangle}>At risk · {formatAge(item.stalledMinutes)} without progress</Badge>}
            {item.stale && <Badge tone="rose" icon={Clock}>Stale signal</Badge>}
          </div>
          <p className="mt-1 text-sm text-slate-400">{item.quantity} units</p>
        </div>
        <span className="text-xs text-slate-500">Assignment {item.assignmentId}</span>
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <div><dt className="text-xs uppercase tracking-wide text-slate-500">NGO</dt><dd className="mt-0.5 text-slate-200">{item.ngo?.name || 'NGO'}</dd></div>
        <div><dt className="text-xs uppercase tracking-wide text-slate-500">Pickup area</dt><dd className="mt-0.5 text-slate-200">{item.pickupArea || '—'}</dd></div>
        <div><dt className="text-xs uppercase tracking-wide text-slate-500">Drop-off area</dt><dd className="mt-0.5 text-slate-200">{item.dropoffArea || item.region || '—'}</dd></div>
        <div><dt className="text-xs uppercase tracking-wide text-slate-500">Volunteer</dt><dd className="mt-0.5 text-slate-200">{item.volunteer?.name ? `${item.volunteer.name}${item.volunteer.isYou ? ' (you)' : ''}` : 'Assigned'}</dd></div>
        <div><dt className="text-xs uppercase tracking-wide text-slate-500">Claimed</dt><dd className="mt-0.5 text-slate-200">{formatTime(item.claimedAt)}</dd></div>
        <div><dt className="text-xs uppercase tracking-wide text-slate-500">Last progress</dt><dd className="mt-0.5 text-slate-200">{formatTime(item.lastProgressAt)} · {formatAge(item.stalledMinutes)}</dd></div>
      </dl>
      {item.mine && (
        <Link to="/volunteer" className="inline-flex text-sm text-amber-300 hover:text-amber-200">Manage delivery status in My Assignments</Link>
      )}
      {item.atRisk && (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-rose-200">
            <AlertTriangle size={15} /> Backup suggestions (read-only)
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <BackupItem
              title="Suggested volunteer"
              icon={Users}
              empty="No other available volunteer found in this region."
              lines={volunteerLines}
            />
            <BackupItem
              title="Suggested NGO"
              icon={Package}
              empty="No other verified NGO with enough available stock found nearby."
              lines={ngoLines}
            />
          </div>
          <p className="mt-3 text-xs text-slate-400">
            Suggestions are informational only. Nothing is contacted, reserved, or reassigned automatically.
          </p>
        </div>
      )}
    </article>
  );
}

export default function Drives() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [region, setRegion] = useState('');
  const [category, setCategory] = useState('');
  const [notice, setNotice] = useState(null);

  const boardQuery = useQuery({
    queryKey: ['blanket-run', region, category],
    queryFn: async () => {
      const params = {};
      if (region) params.region = region;
      if (category) params.category = category;
      const { data } = await api.get('/relief/blanket-run', { params });
      return data;
    },
    refetchInterval: 15000,
    placeholderData: (previousData) => previousData,
  });

  const claim = useMutation({
    mutationFn: async (requestId) => (await api.post(`/relief/blanket-run/${requestId}/claim`)).data,
    onSuccess: (data) => {
      setNotice({
        tone: 'success',
        text: `Bundle claimed successfully. Assignment ${data.assignment?.assignmentId || ''} is now in My Assignments.`,
      });
      refreshRelated(qc);
    },
    onError: (error) => {
      setNotice({ tone: 'error', text: error.message || 'Could not claim bundle' });
    },
  });

  const withdraw = useMutation({
    mutationFn: async (requestId) => (await api.post(`/relief/blanket-run/${requestId}/withdraw`)).data,
    onSuccess: () => {
      setNotice({ tone: 'success', text: 'Open bundle withdrawn and reserved stock released.' });
      refreshRelated(qc);
    },
    onError: (error) => {
      setNotice({ tone: 'error', text: error.message || 'Could not withdraw bundle' });
    },
  });

  const data = boardQuery.data;
  const viewer = data?.viewer;
  const summary = data?.summary || {};
  const thresholds = data?.thresholds || {};
  const busy = claim.isPending || withdraw.isPending;

  const handleClaim = (requestId) => {
    setNotice(null);
    claim.mutate(requestId);
  };

  const handleWithdraw = (requestId) => {
    setNotice(null);
    withdraw.mutate(requestId);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">Live relief coordination</p>
          <h1 className="mt-2 text-3xl font-bold">Blanket Run</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-400">
            Signed in as {user?.email || viewer?.role || 'user'}. This shared operational board shows safe, live relief signals:
            open bundles, reserved stock, pending demand, and active pickups. Personal contact details stay hidden until needed.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="sky"><RefreshCw size={12} />Updated {formatTime(data?.generatedAt)}</Badge>
          {data && <Badge>Stale signal after {thresholds.boardStaleMinutes}m</Badge>}
          {data && <Badge>At-risk after {thresholds.assignmentAtRiskMinutes}m</Badge>}
        </div>
      </div>

      <div className="card space-y-4">
        <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
          <label>
            <span className="label">Region</span>
            <select className="input" value={region} onChange={(event) => setRegion(event.target.value)}>
              <option value="">All regions</option>
              {REGIONS.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label>
            <span className="label">Category</span>
            <select className="input" value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {CATEGORIES.map((item) => <option key={item} value={item}>{titleCase(item)}</option>)}
            </select>
          </label>
          <button type="button" className="btn-secondary gap-2" onClick={() => boardQuery.refetch()} disabled={boardQuery.isFetching}>
            <RefreshCw size={15} className={boardQuery.isFetching ? 'animate-spin' : ''} />
            {boardQuery.isFetching ? 'Refreshing...' : 'Refresh board'}
          </button>
        </div>
        <div className="flex flex-col gap-2 border-t border-slate-800 pt-4 text-sm text-slate-300 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-2">
            <Info size={16} className="mt-0.5 shrink-0 text-amber-300" />
            <span>{viewerMessage(viewer)}</span>
          </div>
          {viewer?.canClaim && <Badge tone="emerald" icon={CheckCircle2}>Available to claim</Badge>}
        </div>
        {viewer?.role === 'VOLUNTEER' && !viewer.canClaim && (
          <div className="flex flex-col gap-3 rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-200 sm:flex-row sm:items-center sm:justify-between">
            <span>{viewerMessage(viewer)}</span>
            <Link to="/volunteer/profile" className="btn-secondary shrink-0">Go to volunteer profile</Link>
          </div>
        )}
      </div>

      {notice && (
        <div className={`rounded-xl border p-4 text-sm ${notice.tone === 'error' ? 'border-rose-500/30 bg-rose-500/10 text-rose-300' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'}`}>
          {notice.text}
        </div>
      )}

      {boardQuery.isError && (
        <div className="card border-rose-500/30 space-y-3">
          <p className="text-rose-300">{boardQuery.error?.message || 'Could not load the Blanket Run board.'}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" onClick={() => boardQuery.refetch()}>Try again</button>
            {user?.role === 'NGO' && <Link to="/ngo" className="btn-secondary">Go to NGO dashboard</Link>}
          </div>
        </div>
      )}

      {boardQuery.isLoading && !data && (
        <div className="card text-slate-400">Loading live relief board...</div>
      )}

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <SummaryCard label="Stock available" value={summary.stockAvailable} detail={`${summary.stockReserved ?? 0} reserved across ${summary.stockGroups ?? 0} region/category group(s)`} icon={Package} tone="emerald" />
            <SummaryCard label="Open for claim" value={summary.openNeeds} detail={`${summary.openQuantity ?? 0} units already reserved and ready for pickup`} icon={HandHeart} tone="amber" />
            <SummaryCard label="Pending demand" value={summary.pendingNeeds} detail={`${summary.pendingQuantity ?? 0} units awaiting approval`} icon={Clock} tone="slate" />
            <SummaryCard label="Active pickups" value={summary.activePickups} detail="Claimed bundles currently being delivered" icon={Truck} tone="sky" />
            <SummaryCard label="At-risk pickups" value={summary.atRiskPickups} detail={`No progress event within ${thresholds.assignmentAtRiskMinutes ?? 30} minutes`} icon={AlertTriangle} tone={(summary.atRiskPickups ?? 0) > 0 ? 'rose' : 'slate'} />
            <SummaryCard label="Stale signals" value={summary.staleCount} detail={`Board signals older than ${thresholds.boardStaleMinutes ?? 15} minutes`} icon={RefreshCw} tone="slate" />
          </div>

          <Section
            title="Open for claim"
            count={data.openNeeds?.length || 0}
            subtitle="Stock is reserved once when a bundle opens. Any available volunteer can claim it atomically."
          >
            {data.openNeeds?.length ? (
              <div className="grid gap-4 xl:grid-cols-2">
                {data.openNeeds.map((item) => (
                  <OpenNeedCard
                    key={item.requestId}
                    item={item}
                    viewer={viewer}
                    busy={busy}
                    claimPending={claim.isPending && claim.variables === item.requestId}
                    withdrawPending={withdraw.isPending && withdraw.variables === item.requestId}
                    onClaim={handleClaim}
                    onWithdraw={handleWithdraw}
                  />
                ))}
              </div>
            ) : (
              <EmptyState>No bundles are open for claim right now. Pending demand below will appear here once opened.</EmptyState>
            )}
          </Section>

          <Section
            title="Live stock"
            count={data.stock?.length || 0}
            subtitle="Aggregated availability by region and category. No internal NGO IDs or contact details are shown."
          >
            {data.stock?.length ? (
              <div className="card overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-slate-400">
                    <tr>
                      <th className="py-2 pr-4">Region</th>
                      <th className="pr-4">Category</th>
                      <th className="pr-4">Available</th>
                      <th className="pr-4">Reserved</th>
                      <th className="pr-4">NGOs</th>
                      <th className="pr-4">Updated</th>
                      <th>Signal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.stock.map((item) => (
                      <tr key={`${item.region}-${item.category}`} className="border-t border-slate-800">
                        <td className="py-3 pr-4">{item.region}</td>
                        <td className="pr-4">{titleCase(item.category)}</td>
                        <td className="pr-4 text-emerald-300">{item.available}</td>
                        <td className="pr-4 text-amber-300">{item.reserved}</td>
                        <td className="pr-4">{item.ngoCount}</td>
                        <td className="pr-4 text-slate-400">{formatAge(item.ageMinutes)}</td>
                        <td>
                          <div className="flex flex-wrap gap-1.5">
                            {item.lowStock && <Badge tone="amber">Low stock</Badge>}
                            {item.stale && <Badge tone="rose" icon={Clock}>Stale</Badge>}
                            {!item.lowStock && !item.stale && <Badge tone="emerald">Live</Badge>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState>No inventory matches these filters.</EmptyState>
            )}
          </Section>

          <Section
            title="Pending demand"
            count={data.pendingDemand?.reduce((sum, item) => sum + (item.pendingCount || 0), 0) || 0}
            subtitle="Read-only operational counts for requests awaiting approval. These are not open for claim yet."
          >
            {data.pendingDemand?.length ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {data.pendingDemand.map((item) => (
                  <article key={`${item.region}-${item.category}`} className="card">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold">{titleCase(item.category)} · {item.region}</h3>
                        <p className="mt-1 text-sm text-slate-400">{item.pendingCount} pending request(s)</p>
                      </div>
                      <Badge tone="slate">AWAITING APPROVAL</Badge>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                      <div><dt className="text-xs uppercase tracking-wide text-slate-500">Requested</dt><dd className="mt-0.5 text-slate-200">{item.requestedQuantity} units</dd></div>
                      <div><dt className="text-xs uppercase tracking-wide text-slate-500">Latest update</dt><dd className="mt-0.5 text-slate-200">{formatAge(item.ageMinutes)}</dd></div>
                    </dl>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {item.stale ? <Badge tone="rose" icon={Clock}>Stale signal</Badge> : <Badge tone="sky">Read-only</Badge>}
                      <Badge>Not yet open for claim</Badge>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState>No pending demand matches these filters.</EmptyState>
            )}
          </Section>

          <Section
            title="Claimed pickups & at-risk"
            count={data.claimedPickups?.length || 0}
            subtitle="Active assignments tracked by progress events. At-risk bundles show read-only backup suggestions only."
          >
            {data.claimedPickups?.length ? (
              <div className="grid gap-4 xl:grid-cols-2">
                {data.claimedPickups.map((item) => <ClaimedPickupCard key={item.assignmentId} item={item} />)}
              </div>
            ) : (
              <EmptyState>No active claimed pickups match these filters.</EmptyState>
            )}
          </Section>

          <div className="card flex flex-col gap-3 text-sm text-slate-400 sm:flex-row sm:items-center sm:justify-between">
            <span className="inline-flex items-start gap-2">
              <MapPin size={16} className="mt-0.5 shrink-0 text-amber-300" />
              Board data refreshes automatically every 15 seconds. Timestamps use progress events rather than proof uploads.
            </span>
            <Link to="/past-drives" className="text-amber-300 hover:text-amber-200">Browse past drives</Link>
          </div>
        </>
      )}
    </div>
  );
}

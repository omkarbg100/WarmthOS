import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock3, Inbox, MapPin, Search, ShieldAlert } from 'lucide-react';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { useActiveNgo } from '../../hooks/useActiveNgo';
import { formatTime, priorityLabel, priorityTone, statusLabel, statusTone, titleCase, timeAgo, urgencyTone } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatusBadge from '../../components/portal/StatusBadge';
import EmptyState from '../../components/portal/EmptyState';
import Drawer from '../../components/portal/Drawer';
import LifecycleSteps from '../../components/portal/LifecycleSteps';
import ReviewActions from '../../components/portal/ReviewActions';
import LiveReliefMap from '../../components/portal/LiveReliefMap';

const FILTERS = ['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

function normalizeItem(item) {
  if (item.request) return { rec: item.rec, request: item.request };
  return { rec: null, request: item };
}

export default function ApprovalQueue() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const { ngoId, ngo, ngos: myNgos, isLoading: ngosLoading, error: ngosError } = useActiveNgo();
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);

  const ngoQueue = useQuery({
    queryKey: ['ngo-requests', ngoId],
    queryFn: async () => {
      const recs = (await api.get('/relief/recommendations', { params: { ngoId } })).data.recommendations || [];
      return Promise.all(recs.map(async (rec) => {
        try {
          const request = (await api.get(`/relief/requests/${rec.requestId}`)).data.request;
          return { rec, request };
        } catch {
          return {
            rec,
            request: {
              requestId: rec.requestId,
              region: '—',
              assistanceType: rec.assistanceType,
              quantity: 0,
              urgency: rec.urgency,
              priorityScore: rec.priorityScore,
              status: rec.status,
              description: rec.reasoning,
              createdAt: rec.createdAt,
            },
          };
        }
      }));
    },
    enabled: !isAdmin && Boolean(ngoId),
    refetchInterval: 20000,
  });

  const adminQueue = useQuery({
    queryKey: ['admin-requests'],
    queryFn: async () => (await api.get('/admin/recommendations/pending')).data.requests || [],
    enabled: isAdmin,
    refetchInterval: 20000,
  });

  const allNgos = useQuery({
    queryKey: ['all-ngos-for-review'],
    queryFn: async () => (await api.get('/auth/ngos')).data.ngos || [],
    enabled: isAdmin,
  });

  const items = useMemo(() => {
    if (isAdmin) return (adminQueue.data || []).map((request) => ({ rec: null, request }));
    return (ngoQueue.data || []).map(normalizeItem);
  }, [isAdmin, adminQueue.data, ngoQueue.data]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter(({ request }) => {
      if (filter !== 'ALL' && request.urgency !== filter) return false;
      if (!query) return true;
      return [request.requestId, request.region, request.assistanceType, request.citizenName, request.description]
        .some((value) => String(value || '').toLowerCase().includes(query));
    });
  }, [items, filter, search]);

  const loading = isAdmin ? adminQueue.isLoading : (ngosLoading || (Boolean(ngoId) && ngoQueue.isLoading));
  const error = isAdmin
    ? adminQueue.error
    : (ngosError || ngoQueue.error);
  const ngosForReview = isAdmin ? (allNgos.data || []) : myNgos;
  const refetch = () => (isAdmin ? adminQueue.refetch() : ngoQueue.refetch());

  const header = (
    <PageHeader
      eyebrow="Human-in-the-loop queue"
      title={isAdmin ? 'Pending approvals' : 'Incoming requests'}
      subtitle={isAdmin
        ? 'Review AI-ranked relief requests, then approve an assignment, open a bundle for volunteer claim, or reject. No dispatch occurs without a human decision.'
        : 'Requests where your active NGO is an AI-recommended responder. Validate inventory and volunteer coverage, then make the final human decision.'}
      actions={(
        <button type="button" className="btn-secondary" onClick={() => refetch()} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh queue'}
        </button>
      )}
    />
  );

  if (!isAdmin && !ngosLoading && !ngosError && !ngoId) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState
          icon={Inbox}
          title="No NGO profile linked yet"
          description="Register and verify your NGO before reviewing incoming relief requests. You can create your organization profile from Organization Settings."
          action={<Link to="/ngo/settings" className="btn-primary">Set up organization</Link>}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {header}

      {!isAdmin && ngo && ngo.verificationStatus !== 'VERIFIED' && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <ShieldAlert size={18} className="mt-0.5 shrink-0" />
          <p><strong>{ngo.name}</strong> is {titleCase(ngo.verificationStatus)}. An administrator must verify this organization before you can open bundles for claim. You can still review recommendations, but backend validation may block dispatch.</p>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          Could not load the review queue: {error.message}
          <button type="button" className="ml-2 font-semibold underline" onClick={() => refetch()}>Try again</button>
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                filter === value ? 'bg-navy text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'
              }`}
            >
              {value === 'ALL' ? 'All urgencies' : titleCase(value)}
            </button>
          ))}
        </div>
        <label className="relative w-full sm:max-w-xs">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Search request, region, need…" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
      </div>

      {loading && (
        <div className="grid gap-4 lg:grid-cols-2">
          {[0, 1, 2, 3].map((key) => <div key={key} className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />)}
        </div>
      )}

      {!loading && !error && filtered.length === 0 && (
        <EmptyState
          icon={Inbox}
          title={items.length === 0 ? 'Nothing waiting for human review' : 'No requests match these filters'}
          description={items.length === 0
            ? 'New AI-analyzed requests will appear here as soon as they need a decision.'
            : 'Try another urgency filter or clear the search query.'}
        />
      )}

      {!loading && filtered.length > 0 && (
        <div className="grid gap-4 xl:grid-cols-2">
          {filtered.map(({ rec, request }) => (
            <article key={request.requestId} className="card flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone={urgencyTone(request.urgency)} dot>{titleCase(request.urgency || 'MEDIUM')} urgency</StatusBadge>
                    <StatusBadge tone={statusTone(request.status)}>{statusLabel(request.status)}</StatusBadge>
                    {request.priorityScore != null && <StatusBadge tone={priorityTone(request.priorityScore)}>{priorityLabel(request.priorityScore)} · {request.priorityScore}</StatusBadge>}
                  </div>
                  <h2 className="mt-2.5 text-lg font-extrabold text-navy">{titleCase(request.assistanceType)} · {request.quantity} units</h2>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1"><MapPin size={12} /> {request.region || 'Region not set'}</span>
                    <span>·</span>
                    <span>{request.citizenName || 'Citizen request'}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1"><Clock3 size={12} /> {timeAgo(request.createdAt)}</span>
                  </p>
                </div>
                <span className="hidden shrink-0 rounded-xl bg-canvas px-3 py-2 font-mono text-[10px] text-slate-500 sm:block">{request.requestId?.slice(0, 14)}…</span>
              </div>

              <p className="line-clamp-2 text-sm leading-relaxed text-slate-600">{request.description || rec?.reasoning || 'No description provided.'}</p>

              <div className="rounded-xl border border-slate-100 bg-canvas/70 p-3 text-xs text-slate-600">
                <span className="font-semibold text-navy">Advisory match:</span>{' '}
                {rec?.reasoning || request.aiRecommendation?.reasoning || 'Priority ranked by deterministic AI analysis.'}
                {(rec?.distanceKm != null || request.aiRecommendation?.rankedNgoIds?.length) && (
                  <span className="ml-1 text-slate-400">
                    {rec?.distanceKm != null ? `· ${rec.distanceKm} km from NGO` : ''}
                    {request.aiRecommendation?.rankedNgoIds?.length ? `· ${request.aiRecommendation.rankedNgoIds.length} NGO(s) ranked` : ''}
                  </span>
                )}
              </div>

              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                <span className="text-[11px] text-slate-400">Submitted {formatTime(request.createdAt)}</span>
                <button type="button" className="btn-primary" onClick={() => setSelected({ rec, request })}>
                  Review & decide <ArrowRight size={15} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Review ${titleCase(selected.request.assistanceType)} request` : ''}
        eyebrow={selected ? selected.request.requestId : ''}
        width="max-w-2xl"
      >
        {selected && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={urgencyTone(selected.request.urgency)} dot>{titleCase(selected.request.urgency || 'MEDIUM')} urgency</StatusBadge>
              <StatusBadge tone={statusTone(selected.request.status)}>{statusLabel(selected.request.status)}</StatusBadge>
              {selected.request.priorityScore != null && <StatusBadge tone={priorityTone(selected.request.priorityScore)}>Priority {selected.request.priorityScore}</StatusBadge>}
            </div>

            <LifecycleSteps status={selected.request.status} />

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="card-muted">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Request</p>
                <p className="mt-1 text-sm font-semibold text-navy">{titleCase(selected.request.assistanceType)} · {selected.request.quantity} units</p>
                <p className="mt-1 text-xs text-slate-500">{selected.request.region}</p>
              </div>
              <div className="card-muted">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Citizen</p>
                <p className="mt-1 text-sm font-semibold text-navy">{selected.request.citizenName || 'Not provided'}</p>
                <p className="mt-1 text-xs text-slate-500">{selected.request.contactPhone || 'No phone provided'} · {formatTime(selected.request.createdAt)}</p>
              </div>
            </div>

            <div>
              <p className="label">Description</p>
              <p className="rounded-xl border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-700">{selected.request.description || 'No description provided.'}</p>
            </div>

            {selected.request.latitude != null && selected.request.longitude != null && (
              <div>
                <p className="label">Request location</p>
                <LiveReliefMap
                  markers={[{
                    id: selected.request.requestId,
                    kind: 'request',
                    latitude: selected.request.latitude,
                    longitude: selected.request.longitude,
                    title: `${titleCase(selected.request.assistanceType)} request`,
                    subtitle: selected.request.region,
                    detail: `${selected.request.quantity} units · ${titleCase(selected.request.urgency)} urgency`,
                  }]}
                  height="230px"
                  showControls={false}
                  showLegend={false}
                />
              </div>
            )}

            {selected.request.photos?.length > 0 && (
              <div>
                <p className="label">Attached files</p>
                <div className="flex flex-wrap gap-2">
                  {selected.request.photos.map((photo) => <StatusBadge key={photo.key} tone="slate">{photo.fileName || 'Attachment'}</StatusBadge>)}
                </div>
              </div>
            )}

            <div className="border-t border-slate-200 pt-5">
              <h2 className="mb-4 text-base font-extrabold text-navy">Human decision</h2>
              {selected.rec && (
                <div className="mb-4 rounded-xl border border-slate-200 bg-canvas/60 p-3 text-xs text-slate-600">
                  <strong>Your NGO match:</strong> rank #{selected.rec.rank}{selected.rec.distanceKm != null ? ` · ${selected.rec.distanceKm} km away` : ''}. {selected.rec.reasoning}
                </div>
              )}
              <ReviewActions
                request={selected.request}
                ngos={ngosForReview}
                fixedNgoId={isAdmin ? '' : ngoId}
                onDone={() => refetch()}
              />
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}

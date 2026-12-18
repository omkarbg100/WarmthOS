import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, Building2, CheckCircle2, Clock3, FileText, MapPin, Phone, Sparkles, User,
} from 'lucide-react';
import { api } from '../../config/api';
import { formatTime, priorityLabel, priorityTone, statusLabel, statusTone, titleCase, urgencyTone } from '../../utils/format';
import StatusBadge from '../../components/portal/StatusBadge';
import LifecycleSteps from '../../components/portal/LifecycleSteps';
import LiveReliefMap from '../../components/portal/LiveReliefMap';
import EmptyState from '../../components/portal/EmptyState';

const STATUS_COPY = {
  SUBMITTED: 'Your request has been received and is waiting for AI-assisted review.',
  AI_ANALYZED: 'AI analysis is complete and your request is moving into human review.',
  PENDING_APPROVAL: 'An NGO coordinator or admin is reviewing stock and volunteer availability. AI only advises — a person makes the decision.',
  OPEN_FOR_CLAIM: 'A verified NGO validated the bundle and opened it for a volunteer to claim. Reserved stock is held for your request.',
  ASSIGNED: 'A volunteer has been assigned and will pick up your relief bundle.',
  PICKED_UP: 'The volunteer has picked up your relief bundle.',
  IN_TRANSIT: 'Your relief is on the way to the delivery region.',
  DELIVERED: 'Your relief has been delivered. Thank you for using WarmthOS.',
  REJECTED: 'This request was rejected during human review.',
  CANCELLED: 'This request was cancelled. Submit a new request if you still need assistance.',
};

export default function RequestDetail() {
  const { id } = useParams();
  const request = useQuery({
    queryKey: ['request', id],
    queryFn: async () => (await api.get(`/relief/requests/${id}`)).data.request,
    refetchInterval: 20000,
  });
  const shelters = useQuery({
    queryKey: ['public-shelters'],
    queryFn: async () => (await api.get('/public/shelters')).data.shelters || [],
  });

  const r = request.data;
  const shelter = r?.ngoId ? (shelters.data || []).find((item) => item.ngoId === r.ngoId) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/citizen/requests" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-navy"><ArrowLeft size={14} /> My requests</Link>
          <h1 className="mt-2 text-2xl font-extrabold text-navy sm:text-3xl">{r ? `${titleCase(r.assistanceType)} request` : 'Request details'}</h1>
          {r && <p className="mt-1 font-mono text-xs text-slate-400">{r.requestId}</p>}
        </div>
        <button type="button" className="btn-secondary" onClick={() => request.refetch()} disabled={request.isFetching}>{request.isFetching ? 'Refreshing…' : 'Refresh status'}</button>
      </div>

      {request.isLoading && <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
      {request.error && (
        <EmptyState
          icon={FileText}
          title="Could not load this request"
          description={request.error.status === 403 ? 'This request belongs to a different citizen account.' : request.error.message}
          action={<Link to="/citizen/requests" className="btn-secondary">Back to My Requests</Link>}
        />
      )}

      {r && (
        <>
          {r.latitude != null && r.longitude != null && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-panel">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <p className="flex items-center gap-1.5 text-sm font-bold text-navy"><MapPin size={15} className="text-accent" /> Location on file</p>
                <p className="text-[11px] text-slate-400">Visible to you and authorized reviewers only — never shown on public maps.</p>
              </div>
              <div className="h-[220px]">
                <LiveReliefMap
                  markers={[{
                    id: r.requestId,
                    kind: 'request',
                    latitude: r.latitude,
                    longitude: r.longitude,
                    title: `${titleCase(r.assistanceType)} request`,
                    subtitle: r.region,
                    detail: `${r.quantity} units · ${titleCase(r.urgency)} urgency`,
                  }]}
                  height="220px"
                  showControls={false}
                  showLegend={false}
                />
              </div>
            </div>
          )}

          <div className="grid gap-6 xl:grid-cols-[1.45fr_1fr]">
            <div className="space-y-6">
              <section className="card space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="eyebrow">Current status</p>
                    <h2 className="mt-1.5 text-xl font-extrabold text-navy">{statusLabel(r.status)}</h2>
                    <p className="mt-1 max-w-xl text-sm leading-relaxed text-slate-600">{STATUS_COPY[r.status] || 'Status update received.'}</p>
                  </div>
                  <StatusBadge tone={statusTone(r.status)} dot>{statusLabel(r.status)}</StatusBadge>
                </div>
                <div>
                  <p className="label">Progress timeline</p>
                  <LifecycleSteps status={r.status} />
                </div>
                {r.status === 'REJECTED' && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
                    <p className="font-semibold">Reason recorded by reviewer</p>
                    <p className="mt-1 text-xs leading-relaxed">{r.rejectionReason || 'No reason was provided. You may submit a new request with clearer details.'}</p>
                  </div>
                )}
              </section>

              <section className="card">
                <h2 className="text-base font-extrabold text-navy">Request details</h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="card-muted"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Assistance</p><p className="mt-1 text-sm font-semibold text-navy">{titleCase(r.assistanceType)} · {r.quantity} units</p></div>
                  <div className="card-muted"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Region</p><p className="mt-1 text-sm font-semibold text-navy">{r.region}</p></div>
                  <div className="card-muted"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Urgency</p><div className="mt-1.5"><StatusBadge tone={urgencyTone(r.urgency)}>{titleCase(r.urgency)}</StatusBadge></div></div>
                  <div className="card-muted"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Priority score</p><div className="mt-1.5">{r.priorityScore != null ? <StatusBadge tone={priorityTone(r.priorityScore)}>{priorityLabel(r.priorityScore)} · {r.priorityScore}</StatusBadge> : <span className="text-sm text-slate-400">Not scored yet</span>}</div></div>
                  <div className="card-muted"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Submitted</p><p className="mt-1 text-sm font-semibold text-navy">{formatTime(r.createdAt)}</p></div>
                  <div className="card-muted"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Last updated</p><p className="mt-1 text-sm font-semibold text-navy">{formatTime(r.updatedAt)}</p></div>
                </div>
                <div className="mt-4">
                  <p className="label">Your description</p>
                  <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-700">{r.description}</p>
                </div>
                {(r.citizenName || r.contactPhone) && (
                  <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-500">
                    {r.citizenName && <span className="inline-flex items-center gap-1.5"><User size={13} /> {r.citizenName}</span>}
                    {r.contactPhone && <span className="inline-flex items-center gap-1.5"><Phone size={13} /> {r.contactPhone}</span>}
                    <span className="text-slate-400">· Shared only with authorized responders</span>
                  </div>
                )}
                {(r.photos || []).length > 0 && (
                  <div className="mt-4">
                    <p className="label">Attachments</p>
                    <div className="flex flex-wrap gap-2">
                      {r.photos.map((photo) => <StatusBadge key={photo.key} tone="slate"><FileText size={11} /> {photo.fileName || 'File'}</StatusBadge>)}
                    </div>
                  </div>
                )}
              </section>

              {r.aiRecommendation && (
                <section className="card border-orange-200 bg-orange-50/40">
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-accent"><Sparkles size={17} /></span>
                    <div>
                      <h2 className="text-base font-extrabold text-navy">AI-assisted review (advisory only)</h2>
                      <p className="mt-1 text-sm leading-relaxed text-slate-700">{r.aiRecommendation.reasoning || 'The request was scored and matched by deterministic analysis.'}</p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <StatusBadge tone="accent">Priority {r.aiRecommendation.priorityScore ?? '—'}</StatusBadge>
                        <StatusBadge tone="slate">Urgency {titleCase(r.aiRecommendation.urgency || r.urgency)}</StatusBadge>
                        <StatusBadge tone="slate">Model: {r.aiRecommendation.model || 'deterministic / fallback'}</StatusBadge>
                        {r.aiRecommendation.analyzedAt && <StatusBadge tone="slate">Analyzed {formatTime(r.aiRecommendation.analyzedAt)}</StatusBadge>}
                      </div>
                      <p className="mt-3 text-[11px] leading-relaxed text-slate-500">This model output helps prioritize requests and suggest NGOs. It never approves dispatch or guarantees fulfillment. An authorized NGO coordinator or administrator must validate stock, choose a volunteer, and approve the assignment.</p>
                    </div>
                  </div>
                </section>
              )}
            </div>

            <aside className="space-y-4">
              {shelter || r.ngoId ? (
                <div className="card">
                  <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><Building2 size={17} className="text-verified" /> Assigned relief organization</h2>
                  {shelter ? (
                    <>
                      <p className="mt-3 text-sm font-bold text-navy">{shelter.name}</p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500">{shelter.address || 'Address not listed'} · {shelter.region}</p>
                      <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                        {shelter.contactPhone && <p className="flex items-center gap-1.5"><Phone size={12} /> {shelter.contactPhone}</p>}
                        {shelter.contactEmail && <p className="flex items-center gap-1.5"><FileText size={12} /> {shelter.contactEmail}</p>}
                      </div>
                      <p className="mt-3 text-[11px] text-slate-400">Only admin-verified organization details are shown here.</p>
                    </>
                  ) : (
                    <p className="mt-3 text-xs leading-relaxed text-slate-500">An organization is linked to your request (ID {String(r.ngoId).slice(0, 14)}…). Public profile details will appear once verified.</p>
                  )}
                </div>
              ) : (
                <div className="card">
                  <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><Clock3 size={17} className="text-accent" /> While you wait</h2>
                  <p className="mt-2 text-xs leading-relaxed text-slate-500">An NGO or admin reviewer will approve your request after validating stock and volunteer availability. No volunteer has been dispatched yet.</p>
                </div>
              )}

              <div className="card">
                <h2 className="text-base font-extrabold text-navy">Status meanings</h2>
                <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
                  <li><strong className="text-navy">Pending approval:</strong> human review of stock and response capacity.</li>
                  <li><strong className="text-navy">Open for claim:</strong> bundle reserved and waiting for a volunteer to claim.</li>
                  <li><strong className="text-navy">Assigned / Picked up / In transit:</strong> a volunteer is handling delivery.</li>
                  <li><strong className="text-navy">Delivered:</strong> relief reached the delivery region; reserved inventory is fulfilled.</li>
                </ul>
              </div>

              <div className="card">
                <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><CheckCircle2 size={17} className="text-verified" /> Need more help?</h2>
                <p className="mt-2 text-xs leading-relaxed text-slate-500">You can submit a separate request for a different assistance category. For immediate emergencies, contact local emergency services.</p>
                <div className="mt-3 grid gap-2">
                  <Link to="/citizen/new" className="btn-primary">New request</Link>
                  <Link to="/citizen/shelters" className="btn-secondary">Nearby shelters</Link>
                </div>
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

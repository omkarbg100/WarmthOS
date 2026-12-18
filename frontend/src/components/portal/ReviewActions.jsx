import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, ShieldCheck, Sparkles, UserCheck } from 'lucide-react';
import { api } from '../../config/api';
import { titleCase } from '../../utils/format';
import StatusBadge from './StatusBadge';

export default function ReviewActions({ request, ngos = [], fixedNgoId = '', onDone }) {
  const qc = useQueryClient();
  const rankedIds = request?.aiRecommendation?.rankedNgoIds || [];
  const defaultNgo = fixedNgoId || rankedIds[0] || ngos[0]?.ngoId || '';
  const [ngoId, setNgoId] = useState(defaultNgo);
  const [volunteerId, setVolunteerId] = useState('');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    setNgoId(defaultNgo);
    setVolunteerId('');
    setReason('');
    setNotice(null);
  }, [request?.requestId, defaultNgo]);

  const { data: volunteers = [] } = useQuery({
    queryKey: ['volunteers', request?.region],
    queryFn: async () => (await api.get('/auth/volunteers', { params: { region: request?.region, availability: 'AVAILABLE' } })).data.volunteers || [],
    enabled: Boolean(request?.region),
  });

  const aiCandidates = request?.aiRecommendation?.candidateVolunteers || [];
  const candidateIds = new Set(aiCandidates.map((item) => item.volunteerId));
  const volunteerOptions = useMemo(() => {
    const rows = volunteers.map((volunteer) => ({
      volunteerId: volunteer.volunteerId,
      name: volunteer.name || 'Volunteer',
      detail: `${volunteer.region || '—'} · ${volunteer.vehicle || 'No vehicle listed'}${volunteer.isReserved ? ' · reserved' : ''}`,
      isAiCandidate: candidateIds.has(volunteer.volunteerId),
      available: volunteer.availability === 'AVAILABLE' && !volunteer.isReserved,
    }));
    for (const candidate of aiCandidates) {
      if (!rows.some((row) => row.volunteerId === candidate.volunteerId)) {
        rows.unshift({
          volunteerId: candidate.volunteerId,
          name: candidate.name || candidate.volunteerId,
          detail: candidate.distanceKm != null ? `AI candidate · ${candidate.distanceKm} km away` : 'AI candidate',
          isAiCandidate: true,
          available: true,
        });
      }
    }
    return rows.sort((a, b) => Number(b.isAiCandidate) - Number(a.isAiCandidate) || Number(b.available) - Number(a.available));
  }, [volunteers, aiCandidates]);

  const ngoOptions = useMemo(() => {
    const list = ngos.map((ngo) => ({ ngoId: ngo.ngoId, name: ngo.name || 'NGO', region: ngo.region || '', verificationStatus: ngo.verificationStatus || 'PENDING', recommended: rankedIds.includes(ngo.ngoId) }));
    return list.sort((a, b) => Number(b.recommended) - Number(a.recommended));
  }, [ngos, rankedIds]);

  const selectedNgo = ngoOptions.find((ngo) => ngo.ngoId === ngoId);
  const canOpen = Boolean(ngoId) && selectedNgo?.verificationStatus === 'VERIFIED';

  const finish = (type, data) => {
    setNotice({ type, data });
    qc.invalidateQueries({ queryKey: ['notifications'] });
    qc.invalidateQueries({ queryKey: ['ngo-requests'] });
    qc.invalidateQueries({ queryKey: ['admin-requests'] });
    qc.invalidateQueries({ queryKey: ['intelligence'] });
    qc.invalidateQueries({ queryKey: ['overview'] });
    qc.invalidateQueries({ queryKey: ['board'] });
    qc.invalidateQueries({ queryKey: ['assignments'] });
    qc.invalidateQueries({ queryKey: ['request', request?.requestId] });
    onDone?.();
  };

  const auto = useMutation({
    mutationFn: async () => (await api.post(`/admin/recommendations/${request.requestId}/auto-assign`, ngoId ? { ngoId } : {})).data,
    onSuccess: (data) => finish('auto', data),
  });
  const open = useMutation({
    mutationFn: async () => (await api.post(`/admin/recommendations/${request.requestId}/open-for-claim`, { ngoId })).data,
    onSuccess: (data) => finish('open', data),
  });
  const approve = useMutation({
    mutationFn: async () => (await api.post(`/admin/recommendations/${request.requestId}/approve`, {
      requestId: request.requestId,
      ngoId,
      volunteerId,
      volunteerName: volunteerOptions.find((item) => item.volunteerId === volunteerId)?.name || undefined,
    })).data,
    onSuccess: (data) => finish('approve', data),
  });
  const reject = useMutation({
    mutationFn: async () => (await api.post(`/admin/recommendations/${request.requestId}/reject`, { reason })).data,
    onSuccess: (data) => finish('reject', data),
  });

  const busy = auto.isPending || open.isPending || approve.isPending || reject.isPending;
  const error = auto.error || open.error || approve.error || reject.error;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-orange-200 bg-orange-50/70 p-4">
        <div className="flex items-start gap-2.5">
          <Sparkles size={16} className="mt-0.5 shrink-0 text-accent" />
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-orange-700">AI recommendation · advisory only</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-700">
              {request.aiRecommendation?.reasoning || 'A deterministic priority score and matching recommendation are attached to this request.'}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
              <StatusBadge tone="accent">Priority {request.priorityScore ?? request.aiRecommendation?.priorityScore ?? '—'}</StatusBadge>
              <StatusBadge tone="slate">Urgency {titleCase(request.urgency || 'MEDIUM')}</StatusBadge>
              <StatusBadge tone="slate">Model: {request.aiRecommendation?.model || 'deterministic / fallback'}</StatusBadge>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">Nothing is dispatched until you take one of the human decisions below. All actions are authorized, validated, and audit logged by the backend.</p>
          </div>
        </div>
      </div>

      <div className="card-flat">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-navy">1. Choose implementing NGO</h3>
          {selectedNgo && <StatusBadge tone={selectedNgo.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}>{titleCase(selectedNgo.verificationStatus)}</StatusBadge>}
        </div>
        {ngoOptions.length > 0 ? (
          <select className="input mt-3" value={ngoId} onChange={(event) => setNgoId(event.target.value)} disabled={Boolean(fixedNgoId)}>
            {(fixedNgoId ? ngoOptions.filter((ngo) => ngo.ngoId === fixedNgoId) : ngoOptions).map((ngo) => (
              <option key={ngo.ngoId} value={ngo.ngoId}>
                {ngo.name} · {ngo.region} · {titleCase(ngo.verificationStatus)}{ngo.recommended ? ' · AI recommended' : ''}
              </option>
            ))}
          </select>
        ) : (
          <p className="mt-2 text-sm text-slate-500">No NGO profile is available in this scope.</p>
        )}
        {!canOpen && ngoId && (
          <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700">
            <AlertCircle size={13} className="mt-0.5 shrink-0" /> Opening for volunteer claim requires an admin-verified NGO.
          </p>
        )}
      </div>

      <div className="card-flat">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-navy">2. Approve, open, or reject</h3>
          <ShieldCheck size={16} className="text-verified" />
        </div>
        <div className="mt-3 grid gap-2">
          <button type="button" className="btn-primary w-full" disabled={busy || !ngoId} onClick={() => auto.mutate()}>
            <Sparkles size={15} /> {auto.isPending ? 'Validating & dispatching…' : 'Approve & auto-assign nearest available volunteer'}
          </button>
          <p className="text-[11px] leading-relaxed text-slate-500">Backend validates stock, volunteer availability, and workflow state before creating a dispatch. If no volunteer is available, choose a manual assignment or open for claim.</p>
          <button type="button" className="btn-secondary w-full" disabled={busy || !canOpen} onClick={() => open.mutate()}>
            {open.isPending ? 'Opening bundle…' : 'Open bundled request for volunteer claim'}
          </button>
        </div>
      </div>

      <div className="card-flat">
        <h3 className="flex items-center gap-2 text-sm font-bold text-navy"><UserCheck size={16} /> Manual assignment</h3>
        <p className="mt-1 text-xs text-slate-500">Human-picked volunteer. Only available, non-reserved volunteers are actionable.</p>
        <select className="input mt-3" value={volunteerId} onChange={(event) => setVolunteerId(event.target.value)}>
          <option value="">Select an available volunteer…</option>
          {volunteerOptions.map((volunteer) => (
            <option key={volunteer.volunteerId} value={volunteer.volunteerId} disabled={!volunteer.available}>
              {volunteer.name}{volunteer.isAiCandidate ? ' · AI candidate' : ''} — {volunteer.detail}
            </option>
          ))}
        </select>
        <button type="button" className="btn-success mt-3 w-full" disabled={busy || !ngoId || !volunteerId} onClick={() => approve.mutate()}>
          {approve.isPending ? 'Creating assignment…' : 'Approve with selected volunteer'}
        </button>
      </div>

      <div className="card-flat">
        <h3 className="text-sm font-bold text-navy">Reject request</h3>
        <input className="input mt-2.5" placeholder="Reason (optional, shared in the audit trail)" value={reason} onChange={(event) => setReason(event.target.value)} />
        <button type="button" className="btn-danger mt-2.5 w-full" disabled={busy} onClick={() => reject.mutate()}>
          {reject.isPending ? 'Rejecting…' : 'Reject with reason'}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          <p className="font-semibold">Action could not be completed</p>
          <p className="mt-1 text-xs leading-relaxed">{error.message}</p>
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <p className="flex items-start gap-2 font-semibold"><CheckCircle2 size={16} className="mt-0.5 shrink-0" /> {notice.data?.message || 'Decision recorded by the backend.'}</p>
          {notice.type === 'auto' && notice.data?.selection && (
            <div className="mt-2 space-y-1 text-xs leading-relaxed">
              <p>Assigned to <strong>{notice.data.selection.volunteerName || notice.data.selection.volunteerId}</strong>{notice.data.selection.ngoName ? ` via ${notice.data.selection.ngoName}` : ''}.</p>
              {notice.data.selection.volunteerDistanceKm != null && <p>Volunteer distance to pickup: {notice.data.selection.volunteerDistanceKm} km</p>}
              {notice.data.selection.ngoDistanceKm != null && <p>NGO distance: {notice.data.selection.ngoDistanceKm} km</p>}
              {notice.data.assignment?.assignmentId && <p>Assignment: {notice.data.assignment.assignmentId}</p>}
            </div>
          )}
          {notice.type === 'open' && <p className="mt-1 text-xs">The bundle is now on the Blanket Run board for eligible volunteers to claim. Reserved stock is held by the backend.</p>}
          {notice.type === 'approve' && <p className="mt-1 text-xs">Assignment {notice.data?.assignment?.assignmentId || ''} created for the selected volunteer.</p>}
          {notice.type === 'reject' && <p className="mt-1 text-xs">The request is marked rejected and the reason is stored for auditing.</p>}
        </div>
      )}
    </div>
  );
}

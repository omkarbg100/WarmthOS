import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../../config/api';
import { useActiveNgo } from '../../hooks/useActiveNgo';

export default function Recommendations() {
  const { ngoId, ngo, ngos, setActiveNgoId, isLoading: ngoLoading, error: ngoError, refetch: refetchNgos } = useActiveNgo();
  const qc = useQueryClient();
  const recs = useQuery({ queryKey: ['recs', ngoId], queryFn: async () => (await api.get(`/relief/recommendations?ngoId=${encodeURIComponent(ngoId)}`)).data.recommendations, enabled: !!ngoId });
  const approve = useMutation({
    mutationFn: async (r) => api.post(`/admin/recommendations/${r.requestId}/approve`, { requestId: r.requestId, ngoId, volunteerId: r._volunteerId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['recs', ngoId] });
      qc.invalidateQueries({ queryKey: ['blanket-run'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
    },
  });
  const auto = useMutation({
    mutationFn: async (r) => (await api.post(`/admin/recommendations/${r.requestId}/auto-assign`, { ngoId })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['recs', ngoId] });
      qc.invalidateQueries({ queryKey: ['blanket-run'] });
      qc.invalidateQueries({ queryKey: ['pending-reqs'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
    },
  });
  const open = useMutation({
    mutationFn: async (r) => api.post(`/admin/recommendations/${r.requestId}/open-for-claim`, { ngoId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['recs', ngoId] });
      qc.invalidateQueries({ queryKey: ['blanket-run'] });
      qc.invalidateQueries({ queryKey: ['pending-reqs'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
    },
  });
  const error = auto.error || open.error || approve.error;
  const verified = ngo?.verificationStatus === 'VERIFIED';
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">AI recommendations</h1>
          <p className="mt-1 text-sm text-slate-400">Approve with the nearest available volunteer, assign manually, or open a recommended bundle for volunteers to claim on the Blanket Run board.</p>
        </div>
        <div className="flex flex-wrap gap-2"><Link to="/ngo" className="btn-secondary">NGO dashboard</Link><Link to="/drives" className="btn-secondary">Open Blanket Run board</Link></div>
      </div>

      {ngoError && <div className="card border-rose-500/30 text-sm text-rose-300">Could not load NGO profiles: {ngoError.message}<button type="button" className="ml-3 underline" onClick={() => refetchNgos()}>Try again</button></div>}
      {ngoLoading && <div className="card text-slate-400">Loading NGO profiles...</div>}
      {!ngoLoading && !ngoError && !ngoId && <div className="card text-amber-300">Link an NGO profile first. <Link className="underline" to="/ngo">Go to NGO dashboard</Link>.</div>}
      {ngos.length > 1 && (
        <div className="card">
          <label className="label" htmlFor="recommendations-ngo">Active NGO</label>
          <select id="recommendations-ngo" className="input max-w-md" value={ngoId} onChange={(e) => setActiveNgoId(e.target.value)}>
            {ngos.map((item) => <option key={item.ngoId} value={item.ngoId}>{item.name} — {item.verificationStatus}</option>)}
          </select>
        </div>
      )}
      {ngo && !ngoLoading && (
        <p className="text-sm text-slate-400">Recommendations for <span className="text-slate-200">{ngo.name}</span> ({ngo.verificationStatus})</p>
      )}
      {ngo && !verified && !ngoLoading && (
        <div className="card border-amber-400/30 text-sm text-amber-200">
          Opening recommendations for volunteer claim requires admin verification. Current status: {ngo.verificationStatus}. {ngo.verificationStatus === 'PENDING' ? 'Ask an admin to verify this NGO, then refresh.' : ngo.rejectionReason || 'Register a new NGO profile if needed.'}
        </div>
      )}
      <div className="space-y-3">
        {(recs.data || []).map((r) => (
          <RecCard
            key={`${r.requestId}-${r.ngoId}`}
            rec={r}
            onAuto={() => auto.mutate(r)}
            onApprove={(volunteerId) => approve.mutate({ ...r, _volunteerId: volunteerId })}
            onOpen={() => open.mutate(r)}
            busy={auto.isPending || approve.isPending || open.isPending}
            busyOpen={open.isPending}
            canApprove={!!ngoId && verified}
            canOpen={!!ngoId && verified}
          />
        ))}
        {(recs.data || []).length === 0 && !recs.isLoading && <div className="card text-slate-400">No pending recommendations.</div>}
        {recs.isLoading && ngoId && <div className="card text-slate-400">Loading recommendations...</div>}
      </div>
      {error && <p className="text-rose-400">{error.message}</p>}
      {open.isSuccess && <p className="text-emerald-400">Opened for claim. Volunteers can now claim it and reserved stock is ready.</p>}
      {auto.isSuccess && <p className="text-emerald-400">Auto-assigned to {auto.data?.selection?.volunteerName || 'the nearest volunteer'}{auto.data?.selection?.volunteerDistanceKm != null ? ` (${auto.data.selection.volunteerDistanceKm} km to pickup)` : ''}.</p>}
      {approve.isSuccess && <p className="text-emerald-400">Request approved and assignment created manually.</p>}
    </div>
  );
}

function RecCard({ rec, onAuto, onApprove, onOpen, busy, busyOpen, canApprove, canOpen }) {
  const [volunteerId, setVolunteerId] = useState('');
  return (
    <div className="card">
      <div className="flex items-center justify-between"><div className="font-semibold">Request {rec.requestId}</div><span className="rounded bg-amber-500/20 px-2 py-1 text-xs text-amber-300">{rec.status}</span></div>
      <p className="mt-2 text-sm text-slate-300">{rec.reasoning || 'AI recommended this request for your NGO.'}</p>
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-400"><span>Priority: {rec.priorityScore}</span><span>Urgency: {rec.urgency}</span><span>Distance: {rec.distanceKm ?? '-'} km</span></div>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <button type="button" className="btn-primary" disabled={busy || !canApprove} onClick={onAuto}>Approve &amp; auto-assign</button>
        <button type="button" className="btn-secondary" disabled={busy || !canOpen} onClick={onOpen}>{busyOpen ? 'Opening...' : 'Open for claim'}</button>
      </div>
      <details className="mt-3 text-xs text-slate-400">
        <summary className="cursor-pointer">Manual assignment</summary>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input className="input max-w-xs" placeholder="Volunteer ID (e.g. vol_<userId>)" value={volunteerId} onChange={(e) => setVolunteerId(e.target.value)} />
          <button type="button" className="btn-secondary" disabled={busy || !canApprove || !volunteerId} onClick={() => onApprove(volunteerId)}>Assign manually</button>
        </div>
      </details>
    </div>
  );
}

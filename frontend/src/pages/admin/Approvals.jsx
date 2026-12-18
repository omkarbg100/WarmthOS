import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../config/api';

function errorDetails(error) {
  const details = error?.response?.data?.error?.details;
  return Array.isArray(details) && details.length > 0 ? details : null;
}

export default function Approvals() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey:['pending-reqs'], queryFn: async()=> (await api.get('/relief/requests?status=PENDING_APPROVAL')).data.requests });
  const approve = useMutation({
    mutationFn: async (p) => api.post(`/admin/recommendations/${p.requestId}/approve`, p),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pending-reqs'] });
      qc.invalidateQueries({ queryKey: ['blanket-run'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
    },
  });
  const auto = useMutation({
    mutationFn: async (p) => (await api.post(`/admin/recommendations/${p.requestId}/auto-assign`, {})).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pending-reqs'] });
      qc.invalidateQueries({ queryKey: ['blanket-run'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
    },
  });
  const open = useMutation({
    mutationFn: async (p) => api.post(`/admin/recommendations/${p.requestId}/open-for-claim`, { ngoId: p.ngoId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pending-reqs'] });
      qc.invalidateQueries({ queryKey: ['blanket-run'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
    },
  });
  const reject = useMutation({
    mutationFn: async ({ requestId, reason }) => api.post(`/admin/recommendations/${requestId}/reject`, { requestId, reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pending-reqs'] }),
  });
  const error = auto.error || open.error || approve.error || reject.error;
  const details = errorDetails(error);
  const busy = auto.isPending || open.isPending || approve.isPending || reject.isPending;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Human approval queue</h1>
      <p className="text-sm text-slate-400">Approve with the nearest eligible NGO and available volunteer, assign manually, or open an approved-matching bundle for volunteers to claim on the live Blanket Run board.</p>
      <div className="space-y-3">
        {(q.data || []).map((r) => (
          <Row
            key={r.requestId}
            r={r}
            onAuto={(p) => auto.mutate(p)}
            onApprove={(p) => approve.mutate(p)}
            onOpen={(p) => open.mutate(p)}
            onReject={(p) => reject.mutate(p)}
            busy={busy}
          />
        ))}
        {(q.data || []).length === 0 && <div className="card text-slate-400">No pending requests.</div>}
      </div>
      {error && (
        <div className="card text-rose-400">
          <p>{error.message}</p>
          {details && <ul className="mt-2 space-y-1 text-sm">{details.map((d) => <li key={d.name}>[{d.passed === false ? 'FAILED' : 'ok'}] {d.name}: {d.reason || d.detail || (d.passed ? 'passed' : 'failed')}</li>)}</ul>}
        </div>
      )}
      {open.isSuccess && <p className="text-emerald-400">Opened for claim. Reserved stock is waiting on the Blanket Run board.</p>}
      {auto.isSuccess && <p className="text-emerald-400">Auto-assigned to {auto.data?.selection?.volunteerName || 'the nearest volunteer'} via {auto.data?.selection?.ngoName || 'the nearest NGO'}{auto.data?.selection?.volunteerDistanceKm != null ? ` (${auto.data.selection.volunteerDistanceKm} km to pickup)` : ''}.</p>}
      {approve.isSuccess && <p className="text-emerald-400">Approved and assigned manually.</p>}
      {reject.isSuccess && <p className="text-emerald-400">Request rejected.</p>}
    </div>
  );
}

function Row({ r, onAuto, onApprove, onOpen, onReject, busy }) {
  const ranked = r.aiRecommendation?.rankedNgoIds || [];
  const volunteers = r.aiRecommendation?.candidateVolunteers || [];
  const [ngoId,setNgoId]=useState(ranked[0] || '');
  const [volunteerId,setVolunteerId]=useState(volunteers[0]?.volunteerId || '');
  const [volunteerName,setVolunteerName]=useState(volunteers[0]?.name || '');
  const [reason,setReason]=useState('');
  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between"><div className="font-semibold">{r.assistanceType} · {r.region}</div><span className="text-xs text-slate-400">Priority {r.priorityScore ?? '-'}</span></div>
      <p className="text-sm text-slate-300">{r.description}</p>
      <p className="text-xs text-slate-400">Request: {r.requestId} · Citizen: {r.citizenId}</p>
      {r.aiRecommendation && <p className="text-xs text-slate-400">AI: {r.aiRecommendation.reasoning}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <select className="input" value={ngoId} onChange={e=>setNgoId(e.target.value)}>
          {ranked.length === 0 && <option value="">NGO ID</option>}
          {ranked.map((id)=><option key={id} value={id}>{id}</option>)}
        </select>
        {volunteers.length > 0 ? (
          <select className="input" value={volunteerId} onChange={(e)=>{
            const v = volunteers.find((x)=>x.volunteerId===e.target.value);
            setVolunteerId(e.target.value); setVolunteerName(v?.name || '');
          }}>
            <option value="">Select volunteer</option>
            {volunteers.map((v)=><option key={v.volunteerId} value={v.volunteerId}>{v.name || v.volunteerId}{v.distanceKm!=null?` · ${v.distanceKm}km`:''}</option>)}
          </select>
        ) : (
          <input className="input" placeholder="Volunteer ID (vol_<userId>)" value={volunteerId} onChange={e=>setVolunteerId(e.target.value)} />
        )}
        <input className="input" placeholder="Volunteer name (optional)" value={volunteerName} onChange={e=>setVolunteerName(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" disabled={busy} onClick={() => onAuto({ requestId: r.requestId })}>Approve &amp; auto-assign</button>
          <button type="button" className="btn-secondary" disabled={busy || !ngoId || !volunteerId} onClick={() => onApprove({ requestId: r.requestId, ngoId, volunteerId, volunteerName: volunteerName || undefined })}>Assign manually</button>
          <button type="button" className="btn-secondary" disabled={busy || !ngoId} onClick={() => onOpen({ requestId: r.requestId, ngoId })}>Open for claim</button>
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => onReject({ requestId: r.requestId, reason })}>Reject</button>
        </div>
      </div>
      <input className="input" placeholder="Rejection reason (optional)" value={reason} onChange={e=>setReason(e.target.value)} />
    </div>
  );
}

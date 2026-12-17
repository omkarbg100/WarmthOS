import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../config/api';

export default function Approvals() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey:['pending-reqs'], queryFn: async()=> (await api.get('/relief/requests?status=PENDING_APPROVAL')).data.requests });
  const approve = useMutation({ mutationFn: async (p)=> api.post(`/admin/recommendations/${p.requestId}/approve`, p), onSuccess: ()=> qc.invalidateQueries({queryKey:['pending-reqs']}) });
  const reject = useMutation({ mutationFn: async ({requestId,reason})=> api.post(`/admin/recommendations/${requestId}/reject`, { requestId, reason }), onSuccess: ()=> qc.invalidateQueries({queryKey:['pending-reqs']}) });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Human approval queue</h1>
      <div className="space-y-3">
        {(q.data||[]).map(r => <Row key={r.requestId} r={r} onApprove={(p)=>approve.mutate(p)} onReject={(p)=>reject.mutate(p)} busy={approve.isPending||reject.isPending} />)}
        {(q.data||[]).length===0 && <div className="card text-slate-400">No pending requests.</div>}
      </div>
      {(approve.isError || reject.isError) && <p className="text-rose-400">{(approve.error||reject.error)?.message}</p>}
      {approve.isSuccess && <p className="text-emerald-400">Approved and assigned.</p>}
    </div>
  );
}

function Row({ r, onApprove, onReject, busy }) {
  const [ngoId,setNgoId]=useState(r.aiRecommendation?.rankedNgoIds?.[0] || '');
  const [volunteerId,setVolunteerId]=useState('');
  const [reason,setReason]=useState('');
  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between"><div className="font-semibold">{r.assistanceType} · {r.region}</div><span className="text-xs text-slate-400">Priority {r.priorityScore ?? '-'}</span></div>
      <p className="text-sm text-slate-300">{r.description}</p>
      <p className="text-xs text-slate-400">Request: {r.requestId} · Citizen: {r.citizenId}</p>
      {r.aiRecommendation && <p className="text-xs text-slate-400">AI: {r.aiRecommendation.reasoning}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <input className="input" placeholder="NGO ID" value={ngoId} onChange={e=>setNgoId(e.target.value)} />
        <input className="input" placeholder="Volunteer ID (vol_<userId>)" value={volunteerId} onChange={e=>setVolunteerId(e.target.value)} />
        <div className="flex gap-2"><button className="btn-primary" disabled={busy||!ngoId||!volunteerId} onClick={()=>onApprove({requestId:r.requestId, ngoId, volunteerId})}>Approve</button><button className="btn-secondary" disabled={busy} onClick={()=>onReject({requestId:r.requestId, reason})}>Reject</button></div>
      </div>
      <input className="input" placeholder="Rejection reason (optional)" value={reason} onChange={e=>setReason(e.target.value)} />
    </div>
  );
}

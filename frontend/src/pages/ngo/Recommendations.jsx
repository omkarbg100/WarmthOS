import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';

export default function Recommendations() {
  const { user } = useAuth(); const ngoId = user?.ngoIds?.[0]; const qc = useQueryClient();
  const recs = useQuery({ queryKey:['recs',ngoId], queryFn: async()=> (await api.get(`/relief/recommendations?ngoId=${encodeURIComponent(ngoId)}`)).data.recommendations, enabled: !!ngoId });
  const approve = useMutation({ mutationFn: async (r)=> api.post(`/admin/recommendations/${r.requestId}/approve`, { requestId:r.requestId, ngoId: ngoId, volunteerId: r._volunteerId }), onSuccess: ()=> qc.invalidateQueries({queryKey:['recs',ngoId]}) });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">AI recommendations</h1>
      {!ngoId && <div className="card text-amber-300">Link an NGO profile first.</div>}
      <div className="space-y-3">
        {(recs.data||[]).map(r => <RecCard key={`${r.requestId}-${r.ngoId}`} rec={r} onApprove={(volunteerId)=>approve.mutate({...r,_volunteerId:volunteerId})} busy={approve.isPending} />)}
        {(recs.data||[]).length===0 && <div className="card text-slate-400">No pending recommendations.</div>}
      </div>
      {approve.isError && <p className="text-rose-400">{approve.error.message}</p>}
      {approve.isSuccess && <p className="text-emerald-400">Request approved and assignment created.</p>}
    </div>
  );
}

function RecCard({ rec, onApprove, busy }) {
  const [volunteerId,setVolunteerId]=useState('');
  return (
    <div className="card">
      <div className="flex items-center justify-between"><div className="font-semibold">Request {rec.requestId}</div><span className="rounded bg-amber-500/20 px-2 py-1 text-xs text-amber-300">{rec.status}</span></div>
      <p className="mt-2 text-sm text-slate-300">{rec.reasoning || 'AI recommended this request for your NGO.'}</p>
      <div className="mt-2 flex gap-4 text-xs text-slate-400"><span>Priority: {rec.priorityScore}</span><span>Urgency: {rec.urgency}</span><span>Distance: {rec.distanceKm ?? '-'} km</span></div>
      <div className="mt-4 flex gap-3"><input className="input max-w-xs" placeholder="Volunteer ID (e.g. vol_<userId>)" value={volunteerId} onChange={e=>setVolunteerId(e.target.value)} /><button className="btn-primary" disabled={busy || !volunteerId} onClick={()=>onApprove(volunteerId)}>Approve & assign</button></div>
    </div>
  );
}

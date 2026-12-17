import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../config/api';

const steps = ['SUBMITTED','PENDING_APPROVAL','APPROVED','ASSIGNED','IN_TRANSIT','DELIVERED'];
export default function RequestDetail() {
  const { id } = useParams();
  const { data, isLoading, error } = useQuery({ queryKey:['request',id], queryFn: async()=> (await api.get(`/relief/requests/${id}`)).data.request });
  const r = data;
  return (
    <div className="space-y-5">
      {isLoading && <p className="text-slate-400">Loading...</p>}
      {error && <p className="text-rose-400">{error.message}</p>}
      {r && (<>
        <div className="card">
          <div className="flex items-center justify-between"><h1 className="text-2xl font-bold">{r.assistanceType} request</h1><span className="rounded bg-slate-800 px-3 py-1 text-sm">{r.status}</span></div>
          <p className="mt-2 text-slate-300">{r.description}</p>
          <div className="mt-4 grid gap-3 text-sm text-slate-400 sm:grid-cols-4"><div>Region: <span className="text-slate-200">{r.region}</span></div><div>Quantity: <span className="text-slate-200">{r.quantity}</span></div><div>Urgency: <span className="text-slate-200">{r.urgency}</span></div><div>Priority: <span className="text-slate-200">{r.priorityScore ?? 'Pending AI'}</span></div></div>
        </div>
        <div className="card">
          <h2 className="font-semibold">Status timeline</h2>
          <div className="mt-4 flex flex-wrap gap-2">{steps.map(s => { const active = steps.indexOf(s) <= Math.max(0, steps.indexOf(r.status)); return <span key={s} className={`rounded-full px-3 py-1 text-xs ${active ? 'bg-amber-400 text-slate-950':'bg-slate-800 text-slate-400'}`}>{s}</span>; })}</div>
          {r.status==='REJECTED' && <p className="mt-3 text-sm text-rose-400">Rejected: {r.rejectionReason || 'No reason provided'}</p>}
        </div>
        {r.aiRecommendation && <div className="card"><h2 className="font-semibold">AI recommendation</h2><p className="mt-2 text-sm text-slate-300">{r.aiRecommendation.reasoning}</p><p className="mt-2 text-xs text-slate-500">Model: {r.aiRecommendation.model} · Priority: {r.aiRecommendation.priorityScore}</p></div>}
      </>)}
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../../config/api';

const badge = (s) => ({SUBMITTED:'bg-slate-700',PENDING_APPROVAL:'bg-amber-500/20 text-amber-300',ASSIGNED:'bg-blue-500/20 text-blue-300',IN_TRANSIT:'bg-indigo-500/20 text-indigo-300',DELIVERED:'bg-emerald-500/20 text-emerald-300',REJECTED:'bg-rose-500/20 text-rose-300'}[s] || 'bg-slate-700');

export default function CitizenDashboard() {
  const { data, isLoading, error } = useQuery({ queryKey:['my-requests'], queryFn: async()=> (await api.get('/relief/requests')).data.requests });
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between"><div><h1 className="text-2xl font-bold">My relief requests</h1><p className="text-sm text-slate-400">Track help requests and delivery status.</p></div><Link className="btn-primary" to="/citizen/new">Request help</Link></div>
      {isLoading && <p className="text-slate-400">Loading...</p>}
      {error && <p className="text-rose-400">{error.message}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {(data||[]).map(r => (
          <Link key={r.requestId} to={`/citizen/requests/${r.requestId}`} className="card block hover:border-amber-400/40">
            <div className="flex items-center justify-between"><span className="font-semibold">{r.assistanceType}</span><span className={`rounded px-2 py-1 text-xs ${badge(r.status)}`}>{r.status}</span></div>
            <p className="mt-2 text-sm text-slate-300">{r.description}</p>
            <div className="mt-3 flex gap-4 text-xs text-slate-400"><span>Region: {r.region}</span><span>Qty: {r.quantity}</span><span>Urgency: {r.urgency}</span></div>
          </Link>
        ))}
        {(data||[]).length===0 && !isLoading && <div className="card text-slate-400">No requests yet. Create one to get started.</div>}
      </div>
    </div>
  );
}

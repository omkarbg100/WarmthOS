import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../../config/api';

export default function AdminDashboard() {
  const { data, isLoading } = useQuery({ queryKey:['overview'], queryFn: async()=> (await api.get('/admin/operations/overview')).data });
  const metrics = [
    ['Pending approvals', data?.pending ?? 0],
    ['Open for claim', data?.openForClaim ?? 0],
    ['Submitted', data?.submitted ?? 0],
    ['In transit', data?.inTransit ?? 0],
    ['Delivered', data?.delivered ?? 0],
    ['Pending NGOs', data?.pendingNgos ?? 0],
    ['Verified NGOs', data?.verifiedNgos ?? 0],
    ['Low-stock items', data?.lowStockCount ?? 0],
    ['Regional deficits', (data?.regionalDeficits || []).filter((r)=> r.available <= (data?.lowStockThreshold ?? 5)).length],
  ];
  const recentRequests = data?.recentRequests || [];
  const lowStock = data?.lowStock || [];
  const activity = data?.recentActivity || [];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Operations overview</h1>
        <Link to="/drives" className="btn-secondary">Open Blanket Run board</Link>
      </div>
      {isLoading && <p className="text-slate-400">Loading KPIs...</p>}
      <div className="grid gap-4 sm:grid-cols-4">{metrics.map(([label,value]) => <div key={label} className="card"><div className="text-sm text-slate-400">{label}</div><div className="mt-2 text-3xl font-bold">{value}</div></div>)}</div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card overflow-x-auto">
          <h2 className="font-semibold">Regional deficits</h2>
          <table className="mt-4 w-full text-left text-sm"><thead className="text-slate-400"><tr><th className="py-2">Region</th><th>Available</th><th>Reserved</th><th>NGOs</th></tr></thead>
            <tbody>{(data?.regionalDeficits || []).map((r)=><tr key={r.region} className="border-t border-slate-800"><td className="py-2">{r.region}</td><td>{r.available}</td><td>{r.reserved}</td><td>{r.ngos}</td></tr>)}
            {(data?.regionalDeficits || []).length===0 && <tr><td className="py-3 text-slate-400" colSpan="4">No regional inventory yet.</td></tr>}</tbody></table>
        </div>
        <div className="card overflow-x-auto">
          <h2 className="font-semibold">Low stock (≤ {data?.lowStockThreshold ?? 5})</h2>
          <table className="mt-4 w-full text-left text-sm"><thead className="text-slate-400"><tr><th className="py-2">NGO</th><th>Category</th><th>Region</th><th>Available</th></tr></thead>
            <tbody>{lowStock.map((i)=><tr key={`${i.ngoId}-${i.category}`} className="border-t border-slate-800"><td className="py-2">{i.ngoId}</td><td>{i.category}</td><td>{i.region||'-'}</td><td className="text-amber-300">{i.availableQuantity ?? 0}</td></tr>)}
            {lowStock.length===0 && <tr><td className="py-3 text-slate-400" colSpan="4">No low-stock items.</td></tr>}</tbody></table>
        </div>
      </div>
      <div className="card overflow-x-auto">
        <h2 className="font-semibold">Recent requests</h2>
        <table className="mt-4 w-full text-left text-sm"><thead className="text-slate-400"><tr><th className="py-2">Request</th><th>Region</th><th>Category</th><th>Status</th><th>Priority</th></tr></thead>
          <tbody>{recentRequests.map((r)=><tr key={r.requestId} className="border-t border-slate-800"><td className="py-2">{r.requestId}</td><td>{r.region||'-'}</td><td>{r.assistanceType||'-'}</td><td>{r.status}</td><td>{r.priorityScore ?? '-'}</td></tr>)}
          {recentRequests.length===0 && <tr><td className="py-3 text-slate-400" colSpan="5">No recent requests.</td></tr>}</tbody></table>
      </div>
      <div className="card overflow-x-auto">
        <h2 className="font-semibold">Recent activity</h2>
        <table className="mt-4 w-full text-left text-sm"><thead className="text-slate-400"><tr><th className="py-2">Time</th><th>Actor</th><th>Action</th><th>Entity</th></tr></thead>
          <tbody>{activity.map((a)=><tr key={a.auditId} className="border-t border-slate-800"><td className="py-2 pr-3 text-slate-400">{a.createdAt}</td><td className="pr-3">{a.actorRole} {a.actorId}</td><td className="pr-3">{a.action}</td><td>{a.entityType} {a.entityId}</td></tr>)}
          {activity.length===0 && <tr><td className="py-3 text-slate-400" colSpan="4">No activity yet.</td></tr>}</tbody></table>
      </div>
      <div className="card"><h2 className="font-semibold">Human-in-the-loop control</h2><p className="mt-2 text-sm text-slate-300">AI recommends priority and matches. Admins/NGOs validate and approve assignments before dispatch. All decisions are audit logged.</p></div>
    </div>
  );
}

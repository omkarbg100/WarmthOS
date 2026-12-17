import { useQuery } from '@tanstack/react-query';
import { api } from '../../config/api';

export default function AuditLogs() {
  const q = useQuery({ queryKey:['audit'], queryFn: async()=> (await api.get('/admin/audit-logs?limit=100')).data.logs });
  const exportReport = async ()=>{ const { data } = await api.post('/admin/reports/export', {}); window.open(data.downloadUrl, '_blank'); };
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-bold">Audit logs</h1><button className="btn-secondary" onClick={exportReport}>Export report</button></div>
      <div className="card overflow-x-auto">
        <table className="w-full text-left text-sm"><thead className="text-slate-400"><tr><th className="py-2">Time</th><th>Actor</th><th>Action</th><th>Entity</th><th>Status</th></tr></thead>
        <tbody>{(q.data||[]).map(l => <tr key={l.auditId} className="border-t border-slate-800 align-top"><td className="py-2 pr-3 text-slate-400">{l.createdAt}</td><td className="pr-3">{l.actorRole} {l.actorId}</td><td className="pr-3">{l.action}</td><td className="pr-3">{l.entityType} {l.entityId}</td><td>{l.status||'-'}</td></tr>)}
        {(q.data||[]).length===0 && <tr><td className="py-3 text-slate-400" colSpan="5">No audit records yet.</td></tr>}</tbody></table>
      </div>
    </div>
  );
}

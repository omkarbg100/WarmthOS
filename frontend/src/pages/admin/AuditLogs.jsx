import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../config/api';

const EMPTY = { action:'', entityType:'', entityId:'', actorId:'', from:'', to:'' };

export default function AuditLogs() {
  const [draft, setDraft] = useState(EMPTY);
  const [filters, setFilters] = useState(EMPTY);
  const q = useQuery({
    queryKey: ['audit', filters],
    queryFn: async () => {
      const params = new URLSearchParams({ limit: '100' });
      for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
      return (await api.get(`/admin/audit-logs?${params.toString()}`)).data.logs;
    },
  });
  const exportReport = async () => { const { data } = await api.post('/admin/reports/export', {}); window.open(data.downloadUrl, '_blank'); };
  const apply = (event) => { event.preventDefault(); setFilters(draft); };
  const reset = () => { setDraft(EMPTY); setFilters(EMPTY); };
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-bold">Audit logs</h1><button className="btn-secondary" onClick={exportReport}>Export report</button></div>
      <form className="card grid gap-3 sm:grid-cols-3 lg:grid-cols-6" onSubmit={apply}>
        <input className="input" placeholder="Action" value={draft.action} onChange={(e)=>setDraft({...draft, action:e.target.value})} />
        <input className="input" placeholder="Entity type" value={draft.entityType} onChange={(e)=>setDraft({...draft, entityType:e.target.value})} />
        <input className="input" placeholder="Entity ID" value={draft.entityId} onChange={(e)=>setDraft({...draft, entityId:e.target.value})} />
        <input className="input" placeholder="Actor ID" value={draft.actorId} onChange={(e)=>setDraft({...draft, actorId:e.target.value})} />
        <input className="input" type="date" value={draft.from} onChange={(e)=>setDraft({...draft, from:e.target.value})} />
        <input className="input" type="date" value={draft.to} onChange={(e)=>setDraft({...draft, to:e.target.value})} />
        <div className="flex gap-2 sm:col-span-3 lg:col-span-6">
          <button className="btn-primary" type="submit">Apply filters</button>
          <button className="btn-secondary" type="button" onClick={reset}>Reset</button>
        </div>
      </form>
      <div className="card overflow-x-auto">
        <table className="w-full text-left text-sm"><thead className="text-slate-400"><tr><th className="py-2">Time</th><th>Actor</th><th>Action</th><th>Entity</th><th>Status</th></tr></thead>
        <tbody>{(q.data||[]).map(l => <tr key={l.auditId} className="border-t border-slate-800 align-top"><td className="py-2 pr-3 text-slate-400">{l.createdAt}</td><td className="pr-3">{l.actorRole} {l.actorId}</td><td className="pr-3">{l.action}</td><td className="pr-3">{l.entityType} {l.entityId}</td><td>{l.status||'-'}</td></tr>)}
        {(q.data||[]).length===0 && <tr><td className="py-3 text-slate-400" colSpan="5">No audit records match these filters.</td></tr>}</tbody></table>
      </div>
    </div>
  );
}

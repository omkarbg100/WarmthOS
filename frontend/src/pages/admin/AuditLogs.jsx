import { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, FileClock, Eye, RefreshCw, Search, X } from 'lucide-react';
import { api } from '../../config/api';
import { formatTime, statusTone, titleCase } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatusBadge from '../../components/portal/StatusBadge';
import EmptyState from '../../components/portal/EmptyState';
import Drawer from '../../components/portal/Drawer';

const EMPTY = { action: '', entityType: '', entityId: '', actorId: '', from: '', to: '' };
const COMMON_KEYS = new Set(['auditId', 'createdAt', 'actorId', 'actorRole', 'action', 'entityType', 'entityId', 'status']);

function entryDetails(entry) {
  const rest = Object.fromEntries(Object.entries(entry || {}).filter(([key]) => !COMMON_KEYS.has(key)));
  return Object.keys(rest).length ? rest : null;
}

export default function AuditLogs() {
  const [draft, setDraft] = useState(EMPTY);
  const [filters, setFilters] = useState(EMPTY);
  const [selectedId, setSelectedId] = useState('');
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState('');

  const logs = useQuery({
    queryKey: ['audit', filters],
    queryFn: async () => {
      const params = new URLSearchParams({ limit: '100' });
      for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
      return (await api.get(`/admin/audit-logs?${params.toString()}`)).data.logs || [];
    },
  });

  const exportReport = useMutation({
    mutationFn: async () => (await api.post('/admin/reports/export', {})).data,
    onSuccess: (data) => {
      setError('');
      setNotice({ count: data.count, downloads: data.downloads || { json: data.downloadUrl }, bucket: data.bucket });
    },
    onError: (err) => { setError(err.message); setNotice(null); },
  });

  const rows = logs.data || [];
  const selected = rows.find((entry) => entry.auditId === selectedId) || null;
  const activeFilters = useMemo(() => Object.entries(filters).filter(([, value]) => Boolean(value)), [filters]);
  const hasDraft = useMemo(() => Object.values(draft).some(Boolean), [draft]);

  const apply = (event) => {
    event.preventDefault();
    setFilters({ ...draft });
    setSelectedId('');
  };
  const reset = () => { setDraft(EMPTY); setFilters(EMPTY); setSelectedId(''); };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Audit Logs"
        title="Trace every human decision and system action"
        subtitle="Approvals, auto-dispatches, rejections, role changes, verification decisions, document views, and exports are recorded with actor, entity, timestamp, and outcome context."
        actions={(
          <>
            <button type="button" className="btn-secondary" onClick={() => logs.refetch()} disabled={logs.isFetching}>
              <RefreshCw size={14} className={logs.isFetching ? 'animate-spin' : ''} /> {logs.isFetching ? 'Refreshing…' : 'Refresh'}
            </button>
            <button type="button" className="btn-primary" onClick={() => exportReport.mutate()} disabled={exportReport.isPending}>
              <Download size={14} /> {exportReport.isPending ? 'Preparing export…' : 'Export report'}
            </button>
          </>
        )}
      />

      {notice && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          <span className="flex items-start gap-2"><FileClock size={17} className="mt-0.5 shrink-0" /> Export ready — {notice.count} log record(s) packaged in {notice.bucket || 'audit storage'} with a signed download URL.</span>
          <span className="flex flex-wrap gap-2">
            {notice.downloads?.json && <a className="btn-secondary btn-xs" href={notice.downloads.json} target="_blank" rel="noreferrer">JSON report ↗</a>}
            {notice.downloads?.csv && <a className="btn-secondary btn-xs" href={notice.downloads.csv} target="_blank" rel="noreferrer">CSV report ↗</a>}
            <button type="button" className="btn-secondary btn-xs" onClick={() => setNotice(null)}>Dismiss</button>
          </span>
        </div>
      )}
      {error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>}

      <form className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-6" onSubmit={apply}>
        <label className="block">
          <span className="label">Action</span>
          <input className="input" placeholder="e.g. REQUEST_APPROVED" value={draft.action} onChange={(event) => setDraft({ ...draft, action: event.target.value })} />
        </label>
        <label className="block">
          <span className="label">Entity type</span>
          <input className="input" placeholder="e.g. RELIEF_REQUEST" value={draft.entityType} onChange={(event) => setDraft({ ...draft, entityType: event.target.value })} />
        </label>
        <label className="block">
          <span className="label">Entity ID</span>
          <input className="input" placeholder="req_… / ngo_…" value={draft.entityId} onChange={(event) => setDraft({ ...draft, entityId: event.target.value })} />
        </label>
        <label className="block">
          <span className="label">Actor ID</span>
          <input className="input" placeholder="usr_…" value={draft.actorId} onChange={(event) => setDraft({ ...draft, actorId: event.target.value })} />
        </label>
        <label className="block">
          <span className="label">From date</span>
          <input className="input" type="date" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
        </label>
        <label className="block">
          <span className="label">To date</span>
          <input className="input" type="date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
        </label>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-6">
          <button className="btn-primary" type="submit"><Search size={14} /> Apply filters</button>
          <button className="btn-secondary" type="button" onClick={reset} disabled={!hasDraft && activeFilters.length === 0}>Reset</button>
          <span className="text-xs text-slate-400">{activeFilters.length > 0 ? `${activeFilters.length} active filter(s)` : 'Showing latest 100 records'}</span>
        </div>
      </form>

      {logs.error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load audit logs: {logs.error.message}</div>}
      {logs.isLoading && <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
      {!logs.isLoading && !logs.error && rows.length === 0 && (
        <EmptyState
          icon={FileClock}
          title="No audit records match these filters"
          description={activeFilters.length > 0 ? 'Try broadening the action, entity, actor, or date range filters.' : 'Human approvals, dispatches, and administrative changes will be recorded here.'}
          action={activeFilters.length > 0 ? <button type="button" className="btn-secondary" onClick={reset}>Clear filters</button> : null}
        />
      )}

      {!logs.isLoading && !logs.error && rows.length > 0 && (
        <div className="table-shell">
          <table>
            <thead>
              <tr><th>Time</th><th>Actor</th><th>Action</th><th>Entity</th><th>Status</th><th>Context</th><th className="text-right">Details</th></tr>
            </thead>
            <tbody>
              {rows.map((entry) => {
                const details = entryDetails(entry);
                return (
                  <tr key={entry.auditId}>
                    <td className="whitespace-nowrap text-xs text-slate-500">{formatTime(entry.createdAt)}</td>
                    <td>
                      <p className="text-xs font-semibold text-navy">{entry.actorRole || 'SYSTEM'}</p>
                      <p className="font-mono text-[10px] text-slate-400">{entry.actorId || 'system'}</p>
                    </td>
                    <td><StatusBadge tone={String(entry.action || '').includes('FAIL') ? 'danger' : 'info'}>{titleCase(entry.action || 'Action')}</StatusBadge></td>
                    <td>
                      <p className="text-xs font-semibold text-navy">{titleCase(entry.entityType || 'Record')}</p>
                      <p className="max-w-[150px] truncate font-mono text-[10px] text-slate-400">{entry.entityId || '—'}</p>
                    </td>
                    <td>{entry.status ? <StatusBadge tone={statusTone(entry.status)}>{titleCase(entry.status)}</StatusBadge> : <span className="text-xs text-slate-400">—</span>}</td>
                    <td className="max-w-[240px] truncate text-xs text-slate-500">{details ? Object.entries(details).slice(0, 2).map(([key, value]) => `${titleCase(key)}: ${typeof value === 'object' ? JSON.stringify(value) : value}`).join(' · ') : 'No extra context'}</td>
                    <td>
                      <div className="flex justify-end">
                        <button type="button" className="btn-secondary btn-xs" onClick={() => setSelectedId(entry.auditId)}><Eye size={13} /> View</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Drawer open={Boolean(selected)} onClose={() => setSelectedId('')} eyebrow={selected?.auditId || ''} title={selected ? titleCase(selected.action || 'Audit entry') : ''} width="max-w-xl">
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <StatusBadge tone={String(selected.action || '').includes('FAIL') ? 'danger' : 'info'}>{titleCase(selected.action || 'Action')}</StatusBadge>
              {selected.status && <StatusBadge tone={statusTone(selected.status)}>{titleCase(selected.status)}</StatusBadge>}
              <StatusBadge tone="slate">{selected.actorRole || 'SYSTEM'}</StatusBadge>
            </div>
            <dl className="grid gap-3 sm:grid-cols-2">
              <div className="card-muted"><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Recorded at</dt><dd className="mt-1 text-sm font-medium text-navy">{formatTime(selected.createdAt)}</dd></div>
              <div className="card-muted"><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Actor</dt><dd className="mt-1 break-all font-mono text-xs text-navy">{selected.actorId || 'system'} ({selected.actorRole || 'SYSTEM'})</dd></div>
              <div className="card-muted"><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Entity</dt><dd className="mt-1 break-all text-sm font-medium text-navy">{titleCase(selected.entityType || 'Record')} · {selected.entityId || '—'}</dd></div>
              <div className="card-muted"><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Audit ID</dt><dd className="mt-1 break-all font-mono text-[11px] text-navy">{selected.auditId}</dd></div>
            </dl>
            <div>
              <p className="label">Full recorded payload</p>
              <pre className="max-h-[380px] overflow-auto rounded-xl border border-slate-200 bg-navy p-4 text-[11px] leading-relaxed text-slate-200">{JSON.stringify(selected, null, 2)}</pre>
            </div>
            <button type="button" className="btn-secondary w-full" onClick={() => setSelectedId('')}><X size={14} /> Close details</button>
          </div>
        )}
      </Drawer>
    </div>
  );
}

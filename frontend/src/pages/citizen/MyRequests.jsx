import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ClipboardList, Clock3, HandCoins, Search } from 'lucide-react';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { statusLabel, statusTone, timeAgo, titleCase, urgencyTone } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatCard from '../../components/portal/StatCard';
import StatusBadge from '../../components/portal/StatusBadge';
import EmptyState from '../../components/portal/EmptyState';

const FILTERS = [
  { key: 'ALL', label: 'All requests' },
  { key: 'ACTIVE', label: 'Active' },
  { key: 'DELIVERED', label: 'Delivered' },
  { key: 'CLOSED', label: 'Closed' },
];

export default function MyRequests() {
  const { user } = useAuth();
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const requests = useQuery({
    queryKey: ['my-requests', user?.userId],
    queryFn: async () => (await api.get('/relief/requests')).data.requests || [],
    refetchInterval: 30000,
  });

  const rows = requests.data || [];
  const active = rows.filter((item) => !['DELIVERED', 'REJECTED', 'CANCELLED'].includes(item.status));
  const delivered = rows.filter((item) => item.status === 'DELIVERED');
  const closed = rows.filter((item) => ['REJECTED', 'CANCELLED'].includes(item.status));

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((item) => {
      if (filter === 'ACTIVE' && !active.includes(item)) return false;
      if (filter === 'DELIVERED' && item.status !== 'DELIVERED') return false;
      if (filter === 'CLOSED' && !['REJECTED', 'CANCELLED'].includes(item.status)) return false;
      if (query && ![item.requestId, item.assistanceType, item.region, item.description].some((value) => String(value || '').toLowerCase().includes(query))) return false;
      return true;
    }).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }, [rows, filter, search, active]);

  const counts = { ALL: rows.length, ACTIVE: active.length, DELIVERED: delivered.length, CLOSED: closed.length };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="My Requests"
        title="Track your relief requests"
        subtitle="Every request you submitted, with live status from AI review through NGO approval and volunteer delivery."
        actions={<Link to="/citizen/new" className="btn-primary"><HandCoins size={16} /> New request</Link>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Active requests" value={active.length} icon={Clock3} tone="accent" hint="In review, assigned, or in transit." loading={requests.isLoading} />
        <StatCard label="Delivered" value={delivered.length} icon={CheckCircle2} tone="success" hint="Completed relief deliveries." loading={requests.isLoading} />
        <StatCard label="Total submitted" value={rows.length} icon={ClipboardList} tone="slate" hint="Lifetime requests on your account." loading={requests.isLoading} />
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setFilter(item.key)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${filter === item.key ? 'bg-navy text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'}`}
            >
              {item.label}
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${filter === item.key ? 'bg-white/15 text-white' : 'bg-white text-slate-500'}`}>{counts[item.key]}</span>
            </button>
          ))}
        </div>
        <label className="relative w-full lg:max-w-xs">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Search category, region…" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
      </div>

      {requests.error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load requests: {requests.error.message}</div>}
      {requests.isLoading && <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
      {!requests.isLoading && !requests.error && filtered.length === 0 && (
        <EmptyState
          icon={ClipboardList}
          title={rows.length === 0 ? 'You have not submitted any requests yet' : 'No requests match this filter'}
          description={rows.length === 0 ? 'If you need winter relief support, submit a request and track its progress here.' : 'Try another status filter or clear the search query.'}
          action={rows.length === 0 ? <Link to="/citizen/new" className="btn-primary">Request assistance</Link> : null}
        />
      )}

      {!requests.isLoading && !requests.error && filtered.length > 0 && (
        <div className="table-shell">
          <table>
            <thead>
              <tr><th>Request</th><th>Assistance</th><th>Region</th><th>Urgency</th><th>Status</th><th>Submitted</th><th className="text-right">Action</th></tr>
            </thead>
            <tbody>
              {filtered.map((item) => (
                <tr key={item.requestId}>
                  <td>
                    <p className="font-mono text-[11px] font-semibold text-navy">{item.requestId.slice(0, 16)}…</p>
                    <p className="mt-0.5 max-w-[220px] truncate text-xs text-slate-500">{item.description}</p>
                  </td>
                  <td><p className="font-semibold text-navy">{titleCase(item.assistanceType)}</p><p className="text-xs text-slate-500">{item.quantity} units</p></td>
                  <td className="text-slate-600">{item.region}</td>
                  <td><StatusBadge tone={urgencyTone(item.urgency)}>{titleCase(item.urgency)}</StatusBadge></td>
                  <td><StatusBadge tone={statusTone(item.status)} dot>{statusLabel(item.status)}</StatusBadge></td>
                  <td className="whitespace-nowrap text-xs text-slate-500">{timeAgo(item.createdAt)}</td>
                  <td><div className="flex justify-end"><Link to={`/citizen/requests/${item.requestId}`} className="btn-secondary btn-xs">View details <ArrowRight size={13} /></Link></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

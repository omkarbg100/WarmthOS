import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2, CheckCircle2, HeartHandshake, RefreshCw, Search, ShieldCheck, UserCircle, Users,
} from 'lucide-react';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { ROLE_LABELS, formatDate, initials, timeAgo, titleCase } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatCard from '../../components/portal/StatCard';
import StatusBadge from '../../components/portal/StatusBadge';
import EmptyState from '../../components/portal/EmptyState';
import Drawer from '../../components/portal/Drawer';

const ROLES = ['CITIZEN', 'VOLUNTEER', 'NGO', 'ADMIN'];
const ROLE_TONES = { CITIZEN: 'slate', VOLUNTEER: 'success', NGO: 'accent', ADMIN: 'indigo' };

export default function UserManagement() {
  const { user: actor } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [selectedId, setSelectedId] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const users = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => (await api.get('/admin/users')).data.users || [],
    refetchInterval: 60000,
  });

  const rows = users.data || [];
  const counts = useMemo(() => ROLES.reduce((acc, role) => {
    acc[role] = rows.filter((item) => item.role === role).length;
    return acc;
  }, {}), [rows]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((item) => {
      if (roleFilter !== 'ALL' && item.role !== roleFilter) return false;
      if (query && ![item.name, item.email, item.phone, item.region, item.userId, ...(item.ngoIds || [])].some((value) => String(value || '').toLowerCase().includes(query))) return false;
      return true;
    });
  }, [rows, roleFilter, search]);

  const selected = rows.find((item) => item.userId === selectedId) || null;

  const changeRole = useMutation({
    mutationFn: async ({ userId, role }) => (await api.patch(`/admin/users/${userId}/role`, { role })).data.user,
    onSuccess: (updated) => {
      const target = rows.find((item) => item.userId === updated?.userId);
      setNotice(`${updated?.name || target?.name || 'User'} is now ${ROLE_LABELS[updated?.role] || titleCase(updated?.role)}.`);
      setError('');
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['audit'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
      qc.invalidateQueries({ queryKey: ['intelligence'] });
    },
    onError: (err) => { setError(err.message); setNotice(''); },
  });

  const requestRoleChange = (target, nextRole) => {
    if (!target || nextRole === target.role) return;
    if (target.userId === actor?.userId) {
      setError('You cannot change your own admin role.');
      return;
    }
    const ok = window.confirm(`Change ${target.name || target.email} from ${ROLE_LABELS[target.role] || target.role} to ${ROLE_LABELS[nextRole] || nextRole}? They will access the matching workspace after signing in again.`);
    if (!ok) return;
    changeRole.mutate({ userId: target.userId, role: nextRole });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="User Management"
        title="People and workspace access"
        subtitle="Review registered accounts and manage role access across the citizen, volunteer, NGO, and admin workspaces. Every role change is enforced by the backend and written to the audit trail."
        actions={<button type="button" className="btn-secondary" onClick={() => users.refetch()} disabled={users.isFetching}><RefreshCw size={14} className={users.isFetching ? 'animate-spin' : ''} /> {users.isFetching ? 'Refreshing…' : 'Refresh'}</button>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="All accounts" value={rows.length} icon={Users} tone="slate" hint="Registered users across every workspace." loading={users.isLoading} />
        <StatCard label="Citizens" value={counts.CITIZEN || 0} icon={UserCircle} tone="info" hint="Request assistance and track deliveries." loading={users.isLoading} />
        <StatCard label="Volunteers & NGO staff" value={(counts.VOLUNTEER || 0) + (counts.NGO || 0)} icon={HeartHandshake} tone="success" hint={`${counts.VOLUNTEER || 0} volunteers · ${counts.NGO || 0} NGO coordinators.`} loading={users.isLoading} />
        <StatCard label="Administrators" value={counts.ADMIN || 0} icon={ShieldCheck} tone="accent" hint="The system always keeps at least one admin." loading={users.isLoading} />
      </div>

      {notice && <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800"><CheckCircle2 size={17} className="mt-0.5 shrink-0" /> {notice}</div>}
      {error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>}
      {users.error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load users: {users.error.message}</div>}

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {['ALL', ...ROLES].map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => setRoleFilter(role)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${roleFilter === role ? 'bg-navy text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'}`}
            >
              {role === 'ALL' ? 'All roles' : ROLE_LABELS[role]}
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${roleFilter === role ? 'bg-white/15 text-white' : 'bg-white text-slate-500'}`}>{role === 'ALL' ? rows.length : (counts[role] || 0)}</span>
            </button>
          ))}
        </div>
        <label className="relative w-full lg:max-w-xs">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Search name, email, region…" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
      </div>

      {users.isLoading && <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
      {!users.isLoading && !users.error && filtered.length === 0 && (
        <EmptyState icon={Users} title="No users match these filters" description="Try a different role tab or clear the search box." action={<button type="button" className="btn-secondary" onClick={() => { setSearch(''); setRoleFilter('ALL'); }}>Clear filters</button>} />
      )}

      {!users.isLoading && !users.error && filtered.length > 0 && (
        <div className="table-shell">
          <table>
            <thead>
              <tr><th>Person</th><th>Role</th><th>Region</th><th>NGO scope</th><th>Joined</th><th className="text-right">Change role</th></tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const isSelf = item.userId === actor?.userId;
                const busy = changeRole.isPending && changeRole.variables?.userId === item.userId;
                return (
                  <tr key={item.userId}>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy text-[11px] font-extrabold text-white">{initials(item.name || item.email)}</span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-navy">{item.name || 'Unnamed user'} {isSelf && <span className="ml-1 text-[10px] font-semibold text-accent">(you)</span>}</p>
                          <p className="truncate text-xs text-slate-500">{item.email}</p>
                        </div>
                      </div>
                    </td>
                    <td><StatusBadge tone={ROLE_TONES[item.role] || 'slate'} dot>{ROLE_LABELS[item.role] || titleCase(item.role)}</StatusBadge></td>
                    <td className="text-slate-600">{item.region || '—'}</td>
                    <td>
                      {(item.ngoIds || []).length > 0
                        ? <StatusBadge tone="slate"><Building2 size={11} /> {(item.ngoIds || []).length} NGO(s)</StatusBadge>
                        : <span className="text-xs text-slate-400">—</span>}
                    </td>
                    <td className="whitespace-nowrap text-xs text-slate-500">{formatDate(item.createdAt)}</td>
                    <td>
                      <div className="flex items-center justify-end gap-1.5">
                        <select
                          className="input h-8 w-[132px] py-1 text-xs"
                          value={item.role}
                          disabled={isSelf || busy}
                          title={isSelf ? 'You cannot change your own role' : 'Change workspace role'}
                          onChange={(event) => requestRoleChange(item, event.target.value)}
                        >
                          {ROLES.map((role) => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
                        </select>
                        <button type="button" className="btn-secondary btn-xs" onClick={() => setSelectedId(item.userId)}>View</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white/70 p-4 text-xs leading-relaxed text-slate-500">
        <strong className="text-navy">Role change rules:</strong> administrators cannot change their own role, at least one admin account must remain, and changes take effect for the person on their next sign-in or session refresh. Updates are recorded in Audit Logs with previous and new roles.
      </div>

      <Drawer open={Boolean(selected)} onClose={() => setSelectedId('')} eyebrow={selected?.userId || ''} title={selected?.name || 'User details'} width="max-w-lg">
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={ROLE_TONES[selected.role] || 'slate'} dot>{ROLE_LABELS[selected.role] || titleCase(selected.role)}</StatusBadge>
              {selected.userId === actor?.userId && <StatusBadge tone="accent">Your account</StatusBadge>}
            </div>
            <dl className="grid gap-3 sm:grid-cols-2">
              <div className="card-muted"><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Email</dt><dd className="mt-1 break-all text-sm font-medium text-navy">{selected.email}</dd></div>
              <div className="card-muted"><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Phone</dt><dd className="mt-1 text-sm font-medium text-navy">{selected.phone || 'Not provided'}</dd></div>
              <div className="card-muted"><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Region</dt><dd className="mt-1 text-sm font-medium text-navy">{selected.region || 'Not set'}</dd></div>
              <div className="card-muted"><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Joined</dt><dd className="mt-1 text-sm font-medium text-navy">{formatDate(selected.createdAt)} · {timeAgo(selected.createdAt)}</dd></div>
            </dl>
            <div>
              <p className="label">NGO memberships</p>
              {(selected.ngoIds || []).length > 0 ? (
                <div className="space-y-1.5">
                  {selected.ngoIds.map((ngoId) => <p key={ngoId} className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-[11px] text-slate-600">{ngoId}</p>)}
                </div>
              ) : <p className="text-xs text-slate-400">No NGO scope assigned.</p>}
            </div>
            <div className="card-flat space-y-3">
              <h3 className="text-sm font-bold text-navy">Workspace role</h3>
              <p className="text-xs leading-relaxed text-slate-500">Select a role to update this account. The backend blocks self-demotion and removing the last admin.</p>
              <div className="grid grid-cols-2 gap-2">
                {ROLES.map((role) => (
                  <button
                    key={role}
                    type="button"
                    className={selected.role === role ? 'btn-primary' : 'btn-secondary'}
                    disabled={selected.userId === actor?.userId || selected.role === role || changeRole.isPending}
                    onClick={() => requestRoleChange(selected, role)}
                  >
                    {selected.role === role ? `${ROLE_LABELS[role]} (current)` : `Set ${ROLE_LABELS[role]}`}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}

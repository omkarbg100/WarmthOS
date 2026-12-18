import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell, BellRing, CheckCheck, CheckCircle2, Clock3, Mail, RefreshCw, Save, Settings2, ShieldAlert,
} from 'lucide-react';
import { api } from '../config/api';
import { formatTime, timeAgo, titleCase } from '../utils/format';
import PageHeader from '../components/portal/PageHeader';
import StatCard from '../components/portal/StatCard';
import StatusBadge from '../components/portal/StatusBadge';
import EmptyState from '../components/portal/EmptyState';
import Tabs from '../components/portal/Tabs';

function eventLabel(event) {
  return titleCase(String(event || 'Notification').replace(/_/g, ' '));
}

function eventTone(event) {
  const value = String(event || '');
  if (value.includes('FAIL') || value.includes('SLA') || value.includes('EXPIRED') || value.includes('REJECT')) return 'danger';
  if (value.includes('LOW') || value.includes('STALE') || value.includes('ALERT')) return 'warning';
  if (value.includes('DELIVER') || value.includes('VERIF') || value.includes('APPROV')) return 'success';
  if (value.includes('CLAIM') || value.includes('ASSIGN')) return 'info';
  return 'slate';
}

export default function Notifications() {
  const qc = useQueryClient();
  const [tab, setTab] = useState('all');
  const [prefs, setPrefs] = useState({ inApp: true });
  const [prefsMsg, setPrefsMsg] = useState('');
  const [prefsError, setPrefsError] = useState('');

  const notifications = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await api.get('/notifications')).data.notifications || [],
    refetchInterval: 30000,
  });
  const me = useQuery({
    queryKey: ['profile'],
    queryFn: async () => (await api.get('/auth/me')).data.user,
    staleTime: 30000,
  });

  useEffect(() => {
    const p = me.data?.preferences || {};
    if (me.data) setPrefs({ inApp: p.inApp !== false && p.in_app !== false });
  }, [me.data]);

  const mark = useMutation({
    mutationFn: async (id) => (await api.patch(`/notifications/${id}/read`)).data.notification,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const savePrefs = useMutation({
    mutationFn: async (payload) => (await api.post('/notifications/preferences', payload)).data.preferences,
    onSuccess: (preferences) => {
      if (preferences) setPrefs({ inApp: preferences.inApp !== false && preferences.in_app !== false });
      setPrefsMsg('Notification preferences saved.');
      setPrefsError('');
      qc.invalidateQueries({ queryKey: ['profile'] });
    },
    onError: (err) => { setPrefsError(err.message); setPrefsMsg(''); },
  });

  const rows = notifications.data || [];
  const unread = rows.filter((item) => !item.read);
  const filtered = useMemo(() => (
    tab === 'unread' ? unread : rows
  ).slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))), [rows, unread, tab]);

  const markAll = async () => {
    for (const item of unread) {
      await mark.mutateAsync(item.notificationId).catch(() => {});
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Notifications"
        title="Updates that need your attention"
        subtitle="Approval outcomes, dispatch changes, delivery milestones, low-stock alerts, and review tasks appear here for your role. Mark items as read to keep your unread count accurate."
        actions={<button type="button" className="btn-secondary" onClick={() => notifications.refetch()} disabled={notifications.isFetching}><RefreshCw size={14} className={notifications.isFetching ? 'animate-spin' : ''} /> {notifications.isFetching ? 'Refreshing…' : 'Refresh'}</button>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total notifications" value={rows.length} icon={Bell} tone="slate" hint="Delivered to your account and role scope." loading={notifications.isLoading} />
        <StatCard label="Unread" value={unread.length} icon={BellRing} tone="accent" hint="Unread items drive the sidebar badge." loading={notifications.isLoading} />
        <StatCard label="In-app delivery" value={prefs.inApp ? 'On' : 'Off'} icon={Mail} tone={prefs.inApp ? 'success' : 'slate'} hint="Controlled by your notification preference." loading={me.isLoading} />
      </div>

      {notifications.error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load notifications: {notifications.error.message}</div>}

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Tabs
              tabs={[{ key: 'all', label: 'All', count: rows.length }, { key: 'unread', label: 'Unread', count: unread.length }]}
              value={tab}
              onChange={setTab}
            />
            <button type="button" className="btn-secondary" onClick={markAll} disabled={unread.length === 0 || mark.isPending}>
              <CheckCheck size={15} /> {mark.isPending ? 'Marking…' : 'Mark all read'}
            </button>
          </div>

          {notifications.isLoading && <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />}

          {!notifications.isLoading && filtered.length === 0 && (
            <EmptyState
              icon={Bell}
              title={tab === 'unread' && rows.length > 0 ? 'You are all caught up' : 'No notifications yet'}
              description={tab === 'unread' && rows.length > 0 ? 'Switch to All to review previously read updates.' : 'Updates about your requests, assignments, approvals, and alerts will appear here.'}
              action={tab === 'unread' && rows.length > 0 ? <button type="button" className="btn-secondary" onClick={() => setTab('all')}>View all notifications</button> : null}
            />
          )}

          {!notifications.isLoading && filtered.length > 0 && (
            <div className="space-y-3">
              {filtered.map((item) => {
                const Icon = !item.read ? BellRing : CheckCircle2;
                return (
                  <article key={item.notificationId} className={`card flex items-start gap-4 transition ${item.read ? 'bg-white/70' : 'border-l-4 border-l-accent'}`}>
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.read ? 'bg-slate-100 text-slate-400' : 'bg-orange-50 text-accent'}`}>
                      <Icon size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge tone={eventTone(item.event)}>{eventLabel(item.event)}</StatusBadge>
                        {!item.read && <StatusBadge tone="accent" dot>New</StatusBadge>}
                        {item.requestId && <span className="font-mono text-[10px] text-slate-400">{String(item.requestId).slice(0, 18)}</span>}
                      </div>
                      <p className={`mt-2 text-sm leading-relaxed ${item.read ? 'text-slate-600' : 'font-medium text-navy'}`}>{item.message}</p>
                      <p className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        <span className="inline-flex items-center gap-1"><Clock3 size={11} /> {timeAgo(item.createdAt)}</span>
                        <span>·</span>
                        <span>{formatTime(item.createdAt)}</span>
                      </p>
                    </div>
                    {!item.read && (
                      <button type="button" className="btn-secondary btn-xs shrink-0" disabled={mark.isPending} onClick={() => mark.mutate(item.notificationId)}>
                        Mark read
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <aside className="space-y-4 xl:sticky xl:top-24 xl:self-start">
          <div className="card">
            <div className="flex items-center gap-2">
              <Settings2 size={17} className="text-accent" />
              <h2 className="text-base font-extrabold text-navy">Delivery preferences</h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">Choose whether in-app notifications are delivered for your account. Critical workflow records remain in audit logs regardless of this preference.</p>
            <label className="mt-4 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-canvas/60 p-3.5">
              <span>
                <span className="block text-sm font-bold text-navy">In-app notifications</span>
                <span className="mt-0.5 block text-[11px] text-slate-500">Shows updates in the notification bell and this page.</span>
              </span>
              <input type="checkbox" className="h-4 w-4 accent-accent" checked={prefs.inApp} onChange={(event) => setPrefs({ ...prefs, inApp: event.target.checked })} />
            </label>
            <button type="button" className="btn-primary mt-4 w-full" onClick={() => savePrefs.mutate(prefs)} disabled={savePrefs.isPending || me.isLoading}>
              <Save size={15} /> {savePrefs.isPending ? 'Saving…' : 'Save preferences'}
            </button>
            {prefsMsg && <p className="mt-3 flex items-start gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs font-medium text-emerald-800"><CheckCircle2 size={14} className="mt-0.5 shrink-0" /> {prefsMsg}</p>}
            {prefsError && <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">{prefsError}</p>}
          </div>

          <div className="card">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><ShieldAlert size={17} className="text-accent" /> What you receive</h2>
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li><strong className="text-navy">Citizens:</strong> request approval, rejection, volunteer assignment, and delivery updates.</li>
              <li><strong className="text-navy">Volunteers:</strong> new assignment alerts, reservation changes, and delivery completion records.</li>
              <li><strong className="text-navy">NGOs:</strong> verification outcomes, claimed pickups, low-stock alerts, and pending approvals.</li>
              <li><strong className="text-navy">Admins:</strong> pending-request SLA alerts, expired assignment escalations, and verification tasks.</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}

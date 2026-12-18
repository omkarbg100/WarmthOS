import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CheckCircle2, ClipboardList, LifeBuoy, MapPin, Save, UserCircle } from 'lucide-react';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { formatDate, initials } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatCard from '../../components/portal/StatCard';

const EMPTY = { name: '', phone: '', region: '' };

export default function CitizenProfile() {
  const { user, refreshSession } = useAuth();
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setForm({ name: user?.name || '', phone: user?.phone || '', region: user?.region || '' });
  }, [user?.name, user?.phone, user?.region]);

  const requests = useQuery({
    queryKey: ['my-requests', user?.userId],
    queryFn: async () => (await api.get('/relief/requests')).data.requests || [],
    enabled: Boolean(user?.userId),
  });

  const rows = requests.data || [];
  const delivered = rows.filter((item) => item.status === 'DELIVERED').length;
  const activeCount = rows.filter((item) => !['DELIVERED', 'REJECTED', 'CANCELLED'].includes(item.status)).length;

  const save = useMutation({
    mutationFn: async (payload) => (await api.patch('/auth/me', payload)).data.user,
    onSuccess: async (updated) => {
      setNotice('Profile updated. Your region helps route requests and nearby shelters.');
      setError('');
      if (updated) {
        setForm({ name: updated.name || '', phone: updated.phone || '', region: updated.region || '' });
      }
      try { await refreshSession(); } catch { /* stored session still holds previous profile */ }
      qc.invalidateQueries({ queryKey: ['profile'] });
    },
    onError: (err) => { setError(err.message); setNotice(''); },
  });

  const submit = (event) => {
    event.preventDefault();
    save.mutate({
      name: form.name.trim(),
      phone: form.phone.trim(),
      region: form.region.trim(),
    });
  };

  const dirty = useMemo(() => (
    form.name !== (user?.name || '')
    || form.phone !== (user?.phone || '')
    || form.region !== (user?.region || '')
  ), [form, user?.name, user?.phone, user?.region]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Profile"
        title="Your citizen profile"
        subtitle="Keep your contact details and region current so relief organizations can reach you and route support accurately."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Active requests" value={activeCount} icon={ClipboardList} tone="accent" hint="Requests still being coordinated." loading={requests.isLoading} />
        <StatCard label="Delivered" value={delivered} icon={CheckCircle2} tone="success" hint="Completed relief deliveries." loading={requests.isLoading} />
        <StatCard label="Total requests" value={rows.length} icon={LifeBuoy} tone="info" hint={user?.createdAt ? `Member since ${formatDate(user.createdAt)}` : 'Your history with WarmthOS.'} loading={requests.isLoading} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <section className="card">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-orange-50 text-lg font-extrabold text-accent">{initials(user?.name || user?.email)}</span>
            <div>
              <h2 className="text-lg font-extrabold text-navy">Account details</h2>
              <p className="text-xs text-slate-500">{user?.email} · Citizen account</p>
            </div>
          </div>

          <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={submit}>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="citizen-name">Full name</label>
              <input id="citizen-name" className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
            </div>
            <div>
              <label className="label" htmlFor="citizen-phone">Phone (optional)</label>
              <input id="citizen-phone" className="input" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="+91…" />
              <p className="mt-1 text-[11px] text-slate-400">Shared only with authorized responders for your requests.</p>
            </div>
            <div>
              <label className="label" htmlFor="citizen-region">Region</label>
              <input id="citizen-region" className="input" value={form.region} onChange={(event) => setForm({ ...form, region: event.target.value })} placeholder="e.g. Delhi" />
            </div>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
              <button type="submit" className="btn-primary" disabled={save.isPending || !dirty}>
                <Save size={15} /> {save.isPending ? 'Saving…' : 'Save changes'}
              </button>
              <button type="button" className="btn-secondary" onClick={() => setForm({ name: user?.name || '', phone: user?.phone || '', region: user?.region || '' })} disabled={!dirty || save.isPending}>Reset</button>
              {!dirty && !notice && <span className="text-xs text-slate-400">No unsaved changes.</span>}
            </div>
          </form>

          {notice && <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800"><CheckCircle2 size={15} className="mt-0.5 shrink-0" /> {notice}</div>}
          {error && <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}
        </section>

        <aside className="space-y-4">
          <div className="card">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><UserCircle size={17} className="text-accent" /> Account summary</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3"><dt className="text-slate-500">Role</dt><dd className="font-semibold text-navy">Citizen</dd></div>
              <div className="flex items-center justify-between gap-3"><dt className="text-slate-500">Email</dt><dd className="truncate font-medium text-navy">{user?.email || '—'}</dd></div>
              <div className="flex items-center justify-between gap-3"><dt className="text-slate-500">Region</dt><dd className="font-semibold text-navy">{form.region || 'Not set'}</dd></div>
              <div className="flex items-center justify-between gap-3"><dt className="text-slate-500">Joined</dt><dd className="font-medium text-navy">{formatDate(user?.createdAt)}</dd></div>
              <div className="flex items-center justify-between gap-3"><dt className="text-slate-500">ID</dt><dd className="font-mono text-[11px] text-slate-500">{user?.userId ? `${user.userId.slice(0, 14)}…` : '—'}</dd></div>
            </dl>
          </div>

          <div className="card">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><MapPin size={17} className="text-verified" /> Privacy reminder</h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">Your name, phone number, and request coordinates are never exposed on public maps or to other citizens. Only the NGO and volunteer assigned to your request receive the details needed to help.</p>
            <div className="mt-4 grid gap-2">
              <Link to="/citizen/requests" className="btn-secondary">View my requests</Link>
              <Link to="/citizen/shelters" className="btn-secondary">Find verified shelters</Link>
              <Link to="/notifications" className="btn-secondary">Notification preferences</Link>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

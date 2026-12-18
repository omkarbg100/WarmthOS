import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertTriangle, Boxes, PackagePlus, Plus } from 'lucide-react';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { useActiveNgo } from '../../hooks/useActiveNgo';
import { CATEGORIES, formatDate, titleCase } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatCard from '../../components/portal/StatCard';
import StatusBadge from '../../components/portal/StatusBadge';
import EmptyState from '../../components/portal/EmptyState';

export default function Inventory() {
  const { user } = useAuth();
  const { ngoId, ngo, isLoading: ngoLoading, error: ngoError, refetch } = useActiveNgo();
  const qc = useQueryClient();
  const [form, setForm] = useState({ category: 'BLANKETS', availableQuantity: 10, mode: 'ADD' });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const inventory = useQuery({
    queryKey: ['inv', ngoId],
    queryFn: async () => (await api.get(`/relief/inventory/${ngoId}`)).data.items || [],
    enabled: Boolean(ngoId),
  });

  const save = useMutation({
    mutationFn: async () => api.post(`/relief/inventory/${ngoId}`, {
      ...form,
      availableQuantity: Number(form.availableQuantity),
      region: ngo?.region || user?.region || 'Delhi',
    }),
    onSuccess: () => {
      setNotice(`${titleCase(form.category)} stock ${form.mode === 'ADD' ? 'restocked' : 'updated'}.`);
      setError('');
      qc.invalidateQueries({ queryKey: ['inv', ngoId] });
      qc.invalidateQueries({ queryKey: ['intelligence'] });
      qc.invalidateQueries({ queryKey: ['board'] });
    },
    onError: (err) => { setError(err.message); setNotice(''); },
  });

  const items = inventory.data || [];
  const totals = useMemo(() => items.reduce((acc, item) => {
    acc.available += Number(item.availableQuantity || 0);
    acc.reserved += Number(item.reservedQuantity || 0);
    acc.low += Number(item.availableQuantity || 0) <= 5 ? 1 : 0;
    return acc;
  }, { available: 0, reserved: 0, low: 0 }), [items]);

  const header = (
    <PageHeader
      eyebrow="Stock & readiness"
      title="Inventory"
      subtitle={ngo ? `Manage available and reserved relief stock for ${ngo.name}. Reserved units are held by the backend for approved bundles and dispatches.` : 'Select a verified NGO profile to manage inventory.'}
      actions={<Link to="/ngo" className="btn-secondary">Organization overview</Link>}
    />
  );

  if (ngoLoading) return <div>{header}<div className="mt-6 h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" /></div>;
  if (ngoError) return <div>{header}<div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load NGO profiles: {ngoError.message} <button type="button" className="font-semibold underline" onClick={() => refetch()}>Try again</button></div></div>;
  if (!ngoId) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState icon={Boxes} title="No NGO profile linked" description="Register or link an NGO profile first to manage its relief inventory." action={<Link to="/ngo/settings" className="btn-primary">Organization Settings</Link>} />
      </div>
    );
  }
  return (
    <div className="space-y-6">
      {header}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Available units" value={totals.available} icon={Boxes} tone="success" hint="Units ready to reserve for approved bundles." loading={inventory.isLoading} />
        <StatCard label="Reserved units" value={totals.reserved} icon={PackagePlus} tone="info" hint="Held against in-flight bundles and assignments." loading={inventory.isLoading} />
        <StatCard label="Low-stock lines" value={totals.low} icon={AlertTriangle} tone={totals.low ? 'danger' : 'slate'} hint="At or below 5 available units." loading={inventory.isLoading} />
      </div>

      <div className="card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><Plus size={17} className="text-accent" /> Update stock</h2>
            <p className="mt-1 text-xs text-slate-500">Add increments available units and preserves reservations. Set overwrites available units exactly. Both are recorded in stock history.</p>
          </div>
          {ngo && <StatusBadge tone={ngo.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}>{titleCase(ngo.verificationStatus || 'PENDING')}</StatusBadge>}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          <div>
            <label className="label" htmlFor="stock-category">Category</label>
            <select id="stock-category" className="input" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
              {CATEGORIES.map((category) => <option key={category} value={category}>{titleCase(category)}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="stock-mode">Adjustment mode</label>
            <select id="stock-mode" className="input" value={form.mode} onChange={(event) => setForm({ ...form, mode: event.target.value })}>
              <option value="ADD">Add to stock (restock)</option>
              <option value="SET">Set exact available</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="stock-quantity">Units</label>
            <input id="stock-quantity" className="input" type="number" min="0" value={form.availableQuantity} onChange={(event) => setForm({ ...form, availableQuantity: event.target.value })} />
          </div>
          <button type="button" className="btn-primary" onClick={() => save.mutate()} disabled={save.isPending || form.availableQuantity === ''}>
            {save.isPending ? 'Saving…' : form.mode === 'ADD' ? 'Add stock' : 'Set stock level'}
          </button>
        </div>
        {notice && <p className="mt-3 text-sm font-medium text-verified">{notice}</p>}
        {error && <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      </div>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-navy">Current stock{ngo ? ` · ${ngo.name}` : ''}</h2>
            <p className="text-xs text-slate-500">{ngo?.region || 'Region not set'} · {items.length} tracked categories</p>
          </div>
        </div>

        {inventory.isLoading && <div className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
        {inventory.error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{inventory.error.message}</div>}
        {!inventory.isLoading && !inventory.error && items.length === 0 && (
          <EmptyState icon={Boxes} title="No inventory recorded yet" description="Add your first stock line above so the backend can validate and reserve supplies for relief requests." />
        )}
        {!inventory.isLoading && items.length > 0 && (
          <div className="table-shell">
            <table>
              <thead>
                <tr><th>Category</th><th>Available</th><th>Reserved</th><th>Health</th><th>Region</th><th>Last updated</th></tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const available = Number(item.availableQuantity || 0);
                  return (
                    <tr key={`${item.ngoId || ngoId}-${item.category}`}>
                      <td><span className="font-semibold text-navy">{titleCase(item.category)}</span></td>
                      <td><span className="font-extrabold text-navy">{available}</span> <span className="text-xs text-slate-400">units</span></td>
                      <td>{item.reservedQuantity || 0} units</td>
                      <td>{available <= 5 ? <StatusBadge tone="danger" dot>Low stock</StatusBadge> : <StatusBadge tone="success" dot>Healthy</StatusBadge>}</td>
                      <td className="text-slate-500">{item.region || '—'}</td>
                      <td className="text-xs text-slate-400">{formatDate(item.updatedAt || item.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

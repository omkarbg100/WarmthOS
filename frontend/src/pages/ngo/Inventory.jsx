import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { useActiveNgo } from '../../hooks/useActiveNgo';

export default function Inventory() {
  const { user } = useAuth();
  const { ngoId, ngo, ngos, setActiveNgoId, isLoading: ngoLoading, error: ngoError, refetch } = useActiveNgo();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['inv', ngoId], queryFn: async () => (await api.get(`/relief/inventory/${ngoId}`)).data.items, enabled: !!ngoId });
  const [form, setForm] = useState({ category: 'BLANKETS', availableQuantity: 10, mode: 'ADD' });
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const save = useMutation({
    mutationFn: async () => api.post(`/relief/inventory/${ngoId}`, { ...form, availableQuantity: Number(form.availableQuantity), region: ngo?.region || user?.region || 'Delhi' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['inv', ngoId] }); setMsg('Inventory saved'); setErr(''); },
    onError: (e) => { setErr(e.message); setMsg(''); },
  });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Inventory</h1>
          {ngo && <p className="mt-1 text-sm text-slate-400">Managing stock for <span className="text-slate-200">{ngo.name}</span> ({ngo.verificationStatus})</p>}
        </div>
        <Link to="/ngo" className="btn-secondary">Back to NGO dashboard</Link>
      </div>

      {ngoError && <div className="card border-rose-500/30 text-sm text-rose-300">Could not load NGO profiles: {ngoError.message}<button type="button" className="ml-3 underline" onClick={() => refetch()}>Try again</button></div>}
      {ngoLoading && <div className="card text-slate-400">Loading NGO profiles...</div>}
      {!ngoLoading && !ngoError && !ngoId && <div className="card text-amber-300">Link an NGO profile first. <Link className="underline" to="/ngo">Go to NGO dashboard</Link>.</div>}
      {ngos.length > 1 && (
        <div className="card">
          <label className="label" htmlFor="inventory-ngo">Active NGO</label>
          <select id="inventory-ngo" className="input max-w-md" value={ngoId} onChange={(e) => setActiveNgoId(e.target.value)}>
            {ngos.map((item) => <option key={item.ngoId} value={item.ngoId}>{item.name} — {item.verificationStatus}</option>)}
          </select>
        </div>
      )}

      <div className="card">
        <h2 className="font-semibold">Update stock</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{['BLANKETS', 'CLOTHES', 'FOOD', 'MEDICINES', 'SHELTER'].map((x) => <option key={x}>{x}</option>)}</select>
          <select className="input" value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>
            <option value="ADD">Add to stock (restock)</option>
            <option value="SET">Set exact available</option>
          </select>
          <input className="input" type="number" min="0" value={form.availableQuantity} onChange={(e) => setForm({ ...form, availableQuantity: e.target.value })} />
          <button className="btn-primary" onClick={() => save.mutate()} disabled={!ngoId || save.isPending}>{save.isPending ? 'Saving...' : 'Save stock'}</button>
        </div>
        <p className="mt-2 text-xs text-slate-400">Add mode increments available stock and preserves reserved units. Set mode overwrites available stock.</p>
        {msg && <p className="mt-2 text-sm text-emerald-400">{msg}</p>}
        {err && <p className="mt-2 text-sm text-rose-400">{err}</p>}
      </div>
      <div className="card">
        <h2 className="font-semibold">Current stock{ngo ? ` — ${ngo.name}` : ''}</h2>
        {isLoading && <p className="mt-2 text-slate-400">Loading...</p>}
        <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-slate-400"><tr><th className="py-2">Category</th><th>Available</th><th>Reserved</th><th>Region</th></tr></thead><tbody>
          {(data || []).map((i) => <tr key={i.category} className="border-t border-slate-800"><td className="py-2">{i.category}</td><td>{i.availableQuantity}</td><td>{i.reservedQuantity || 0}</td><td>{i.region || '-'}</td></tr>)}
          {(data || []).length === 0 && !isLoading && <tr><td className="py-3 text-slate-400" colSpan="4">No inventory yet.</td></tr>}
        </tbody></table></div>
      </div>
    </div>
  );
}

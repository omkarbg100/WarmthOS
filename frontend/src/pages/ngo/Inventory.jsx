import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';

export default function Inventory() {
  const { user } = useAuth(); const ngoId = user?.ngoIds?.[0];
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey:['inv',ngoId], queryFn: async()=> (await api.get(`/relief/inventory/${ngoId}`)).data.items, enabled: !!ngoId });
  const [form,setForm]=useState({ category:'BLANKETS', availableQuantity:10, mode:'ADD' });
  const [msg,setMsg]=useState(''); const [err,setErr]=useState('');
  const save = useMutation({ mutationFn: async()=> api.post(`/relief/inventory/${ngoId}`, { ...form, availableQuantity:Number(form.availableQuantity), region: user?.region||'Delhi' }), onSuccess:()=>{ qc.invalidateQueries({queryKey:['inv',ngoId]}); setMsg('Inventory saved'); setErr(''); }, onError:(e)=>{setErr(e.message); setMsg('');} });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Inventory</h1>
      {!ngoId && <div className="card text-amber-300">Link an NGO profile first.</div>}
      <div className="card">
        <h2 className="font-semibold">Update stock</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select className="input" value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{['BLANKETS','CLOTHES','FOOD','MEDICINES','SHELTER'].map(x=><option key={x}>{x}</option>)}</select>
          <select className="input" value={form.mode} onChange={e=>setForm({...form,mode:e.target.value})}>
            <option value="ADD">Add to stock (restock)</option>
            <option value="SET">Set exact available</option>
          </select>
          <input className="input" type="number" min="0" value={form.availableQuantity} onChange={e=>setForm({...form,availableQuantity:e.target.value})} />
          <button className="btn-primary" onClick={()=>save.mutate()} disabled={!ngoId || save.isPending}>{save.isPending?'Saving...':'Save stock'}</button>
        </div>
        <p className="mt-2 text-xs text-slate-400">Add mode increments available stock and preserves reserved units. Set mode overwrites available stock.</p>
        {msg && <p className="mt-2 text-sm text-emerald-400">{msg}</p>}
        {err && <p className="mt-2 text-sm text-rose-400">{err}</p>}
      </div>
      <div className="card">
        <h2 className="font-semibold">Current stock</h2>
        {isLoading && <p className="mt-2 text-slate-400">Loading...</p>}
        <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-slate-400"><tr><th className="py-2">Category</th><th>Available</th><th>Reserved</th><th>Region</th></tr></thead><tbody>
          {(data||[]).map(i => <tr key={i.category} className="border-t border-slate-800"><td className="py-2">{i.category}</td><td>{i.availableQuantity}</td><td>{i.reservedQuantity||0}</td><td>{i.region||'-'}</td></tr>)}
          {(data||[]).length===0 && <tr><td className="py-3 text-slate-400" colSpan="4">No inventory yet.</td></tr>}
        </tbody></table></div>
      </div>
    </div>
  );
}

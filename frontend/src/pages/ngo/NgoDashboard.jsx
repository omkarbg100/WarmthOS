import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';

export default function NgoDashboard() {
  const { user } = useAuth();
  const ngoId = user?.ngoIds?.[0];
  const inv = useQuery({ queryKey:['inv',ngoId], queryFn: async()=> (await api.get(`/relief/inventory/${ngoId}`)).data.items, enabled: !!ngoId });
  const recs = useQuery({ queryKey:['recs',ngoId], queryFn: async()=> (await api.get(`/relief/recommendations?ngoId=${encodeURIComponent(ngoId)}`)).data.recommendations, enabled: !!ngoId });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">NGO dashboard</h1>
      {!ngoId && <div className="card text-amber-300">No NGO profile linked yet. Register your NGO below.</div>}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card"><div className="text-sm text-slate-400">Inventory items</div><div className="mt-2 text-3xl font-bold">{inv.data?.length ?? 0}</div></div>
        <div className="card"><div className="text-sm text-slate-400">Pending recommendations</div><div className="mt-2 text-3xl font-bold">{recs.data?.length ?? 0}</div></div>
        <div className="card"><div className="text-sm text-slate-400">Linked NGO</div><div className="mt-2 text-sm font-semibold break-all">{ngoId || '—'}</div></div>
      </div>
      <div className="flex gap-3"><Link className="btn-primary" to="/ngo/inventory">Manage inventory</Link><Link className="btn-secondary" to="/ngo/recommendations">Review recommendations</Link></div>
      <div className="card"><h2 className="font-semibold">Register NGO profile</h2><NgoRegisterForm /></div>
    </div>
  );
}

function NgoRegisterForm() {
  const [form,setForm]=useState({ name:'', region:'Delhi', latitude:28.6139, longitude:77.209, coverageRadiusKm:25, categories:'BLANKETS,FOOD' });
  const [msg,setMsg]=useState(''); const [err,setErr]=useState(''); const [docFile,setDocFile]=useState(null);
  const set=(k)=>(e)=>setForm({...form,[k]:e.target.value});
  const submit=async(e)=>{
    e.preventDefault(); setErr(''); setMsg('');
    try{
      const payload={...form, latitude:Number(form.latitude), longitude:Number(form.longitude), coverageRadiusKm:Number(form.coverageRadiusKm), categories:form.categories.split(',').map(s=>s.trim()).filter(Boolean)};
      const {data}=await api.post('/auth/ngos', payload);
      const ngoId=data.ngo.ngoId;
      if (docFile) {
        const up=await api.post(`/auth/ngos/${ngoId}/documents/upload-url`, { fileName: docFile.name, contentType: docFile.type || 'application/octet-stream' });
        await fetch(up.data.uploadUrl, { method:'PUT', headers:{ 'Content-Type': docFile.type || 'application/octet-stream' }, body:docFile });
      }
      setMsg(`NGO registered (${ngoId}). Ask an admin to verify it, then re-login to refresh linked NGO.`);
    } catch(e){ setErr(e.message);}
  };
  return <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={submit}>
    <input className="input" placeholder="NGO name" value={form.name} onChange={set('name')} required />
    <input className="input" placeholder="Region" value={form.region} onChange={set('region')} required />
    <input className="input" placeholder="Latitude" value={form.latitude} onChange={set('latitude')} />
    <input className="input" placeholder="Longitude" value={form.longitude} onChange={set('longitude')} />
    <input className="input" placeholder="Coverage radius (km)" value={form.coverageRadiusKm} onChange={set('coverageRadiusKm')} />
    <input className="input" placeholder="Categories (comma separated)" value={form.categories} onChange={set('categories')} />
    <div className="sm:col-span-2"><label className="label">Verification documents</label><input className="input" type="file" accept=".pdf,.png,.jpg,.jpeg,image/*,application/pdf" onChange={e=>setDocFile(e.target.files?.[0]||null)} /></div>
    {msg && <p className="text-sm text-emerald-400 sm:col-span-2">{msg}</p>}
    {err && <p className="text-sm text-rose-400 sm:col-span-2">{err}</p>}
    <button className="btn-primary sm:col-span-2">Register NGO</button>
  </form>;
}

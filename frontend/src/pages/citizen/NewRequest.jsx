import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../config/api';

export default function NewRequest() {
  const nav = useNavigate();
  const [form,setForm]=useState({ region:'Delhi', assistanceType:'BLANKETS', quantity:1, urgency:'MEDIUM', description:'', latitude:'', longitude:'' });
  const [file,setFile]=useState(null); const [err,setErr]=useState(''); const [busy,setBusy]=useState(false);
  const set=(k)=>(e)=>setForm({...form,[k]:e.target.value});
  const submit=async(e)=>{ e.preventDefault(); setErr(''); setBusy(true);
    try {
      const payload = { ...form, quantity:Number(form.quantity) };
      if(form.latitude) payload.latitude = Number(form.latitude);
      if(form.longitude) payload.longitude = Number(form.longitude);
      const { data } = await api.post('/relief/requests', payload);
      const request = data.request;
      if (file) {
        const up = await api.post(`/relief/requests/${request.requestId}/upload-url`, { fileName: file.name, contentType: file.type || 'application/octet-stream' });
        await fetch(up.data.uploadUrl, { method:'PUT', headers:{ 'Content-Type': file.type || 'application/octet-stream' }, body:file });
      }
      nav(`/citizen/requests/${request.requestId}`);
    } catch(e){ setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto max-w-2xl card">
      <h1 className="text-2xl font-bold">Request winter relief</h1>
      <p className="mt-1 text-sm text-slate-400">Submit a request for blankets, clothes, food, medicines, or shelter.</p>
      <form className="mt-6 grid gap-4" onSubmit={submit}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label">Region</label><input className="input" value={form.region} onChange={set('region')} required /></div>
          <div><label className="label">Assistance type</label><select className="input" value={form.assistanceType} onChange={set('assistanceType')}>{['BLANKETS','CLOTHES','FOOD','MEDICINES','SHELTER'].map(x=><option key={x}>{x}</option>)}</select></div>
          <div><label className="label">Quantity</label><input className="input" type="number" min="1" value={form.quantity} onChange={set('quantity')} required /></div>
          <div><label className="label">Urgency</label><select className="input" value={form.urgency} onChange={set('urgency')}>{['LOW','MEDIUM','HIGH','CRITICAL'].map(x=><option key={x}>{x}</option>)}</select></div>
          <div><label className="label">Latitude (optional)</label><input className="input" value={form.latitude} onChange={set('latitude')} placeholder="28.6139" /></div>
          <div><label className="label">Longitude (optional)</label><input className="input" value={form.longitude} onChange={set('longitude')} placeholder="77.2090" /></div>
        </div>
        <div><label className="label">Description</label><textarea className="input min-h-28" value={form.description} onChange={set('description')} required placeholder="Who needs help, where, and what situation are they facing?" /></div>
        <div><label className="label">Photo (optional)</label><input className="input" type="file" accept="image/*" onChange={e=>setFile(e.target.files?.[0]||null)} /></div>
        {err && <p className="text-sm text-rose-400">{err}</p>}
        <button className="btn-primary" disabled={busy}>{busy?'Submitting...':'Submit request'}</button>
      </form>
    </div>
  );
}

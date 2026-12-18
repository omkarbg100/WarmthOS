import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';

export default function VolunteerProfile() {
  const { user } = useAuth();
  const [form,setForm]=useState({ name:user?.name||'', region:user?.region||'Delhi', latitude:28.6139, longitude:77.209, availability:'AVAILABLE', vehicle:'bike' });
  const [msg,setMsg]=useState(''); const [err,setErr]=useState('');
  const set=(k)=>(e)=>setForm({...form,[k]:e.target.value});
  const save=async(e)=>{ e.preventDefault(); setMsg(''); setErr(''); try { await api.post('/auth/volunteers/profile', { ...form, latitude:Number(form.latitude), longitude:Number(form.longitude) }); setMsg('Volunteer profile saved. Your volunteer ID is vol_' + user?.userId); } catch(e){ setErr(e.message);} };
  const setAvailability=async(a)=>{ try{ await api.patch('/auth/volunteers/availability',{availability:a}); setMsg('Availability set to '+a);} catch(e){ setErr(e.message);} };
  return (
    <div className="max-w-2xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Volunteer profile</h1>
        <Link to="/drives" className="btn-secondary">Open Blanket Run board</Link>
      </div>
      <div className="card">
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={save}>
          <input className="input" placeholder="Name" value={form.name} onChange={set('name')} required />
          <input className="input" placeholder="Region" value={form.region} onChange={set('region')} required />
          <input className="input" placeholder="Latitude" value={form.latitude} onChange={set('latitude')} />
          <input className="input" placeholder="Longitude" value={form.longitude} onChange={set('longitude')} />
          <input className="input" placeholder="Vehicle" value={form.vehicle} onChange={set('vehicle')} />
          <select className="input" value={form.availability} onChange={set('availability')}><option>AVAILABLE</option><option>BUSY</option><option>OFFLINE</option></select>
          <button className="btn-primary sm:col-span-2">Save profile</button>
        </form>
        <div className="mt-4 flex gap-2"><button className="btn-secondary" onClick={()=>setAvailability('AVAILABLE')}>Set AVAILABLE</button><button className="btn-secondary" onClick={()=>setAvailability('OFFLINE')}>Set OFFLINE</button></div>
        {msg && <p className="mt-3 text-sm text-emerald-400">{msg}</p>}
        {err && <p className="mt-3 text-sm text-rose-400">{err}</p>}
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../config/api';

export default function Notifications() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey:['notifications'], queryFn: async()=> (await api.get('/notifications')).data.notifications });
  const mark = useMutation({ mutationFn: async(id)=> api.patch(`/notifications/${id}/read`), onSuccess: ()=>qc.invalidateQueries({queryKey:['notifications']}) });
  const [prefs,setPrefs]=useState({ inApp:true });
  const [prefsMsg,setPrefsMsg]=useState('');
  useEffect(()=>{ let active=true; api.get('/auth/me').then(({data})=>{ if(!active) return; const p=data?.user?.preferences||{}; setPrefs({ inApp:p.inApp !== false && p.in_app !== false }); }).catch(()=>{}); return ()=>{ active=false; }; },[]);
  const savePrefs = async()=>{ setPrefsMsg(''); try { const { data }=await api.post('/notifications/preferences', prefs); if(data?.preferences) setPrefs({ inApp:data.preferences.inApp !== false && data.preferences.in_app !== false }); setPrefsMsg('Preferences saved'); } catch(e){ setPrefsMsg(e.message); } };
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Notifications</h1>
      <div className="card">
        <h2 className="font-semibold">Preferences</h2>
        <div className="mt-3 flex flex-wrap gap-4 text-sm">
          <label><input type="checkbox" checked={prefs.inApp} onChange={e=>setPrefs({...prefs,inApp:e.target.checked})} /> In-app</label>
          <button className="btn-secondary" onClick={savePrefs}>Save preferences</button>
        </div>
        {prefsMsg && <p className="mt-2 text-xs text-slate-400">{prefsMsg}</p>}
      </div>
      {isLoading && <p className="text-slate-400">Loading...</p>}
      {error && <p className="text-rose-400">{error.message}</p>}
      <div className="space-y-3">
        {(data||[]).length===0 && <div className="card text-slate-400">No notifications yet.</div>}
        {(data||[]).map(n => (
          <div key={n.notificationId} className={`card flex items-start justify-between gap-4 ${n.read?'opacity-70':''}`}>
            <div>
              <div className="flex items-center gap-2"><span className="font-semibold">{n.event}</span>{!n.read && <span className="rounded bg-amber-400/20 px-2 py-0.5 text-xs text-amber-300">new</span>}</div>
              <p className="mt-1 text-sm text-slate-300">{n.message}</p>
              <p className="mt-1 text-xs text-slate-500">{n.createdAt}</p>
            </div>
            {!n.read && <button className="btn-secondary" onClick={()=>mark.mutate(n.notificationId)}>Mark read</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

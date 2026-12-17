import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../config/api';

export default function NgoVerification() {
  const qc = useQueryClient();
  const [status,setStatus]=useState('PENDING');
  const q = useQuery({ queryKey:['ngos',status], queryFn: async()=> (await api.get(`/auth/ngos?status=${status}`)).data.ngos });
  const act = useMutation({ mutationFn: async ({ngoId,action})=> api.post(`/admin/ngos/${ngoId}/verify`, { status: action }), onSuccess: ()=> qc.invalidateQueries({queryKey:['ngos']}) });
  const viewDocument = async (ngoId, key) => { const { data } = await api.get(`/admin/ngos/${ngoId}/documents/download-url`, { params: { key } }); window.open(data.downloadUrl, '_blank'); };
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-bold">NGO verification</h1><select className="input max-w-xs" value={status} onChange={e=>setStatus(e.target.value)}><option>PENDING</option><option>VERIFIED</option><option>REJECTED</option></select></div>
      <div className="space-y-3">
        {(q.data||[]).map(n => (
          <div key={n.ngoId} className="card space-y-3">
            <div className="flex items-center justify-between gap-4"><div><div className="font-semibold">{n.name}</div><div className="text-sm text-slate-400">{n.region} · {n.verificationStatus} · {n.ngoId}</div></div>{n.verificationStatus==='PENDING' && <div className="flex gap-2"><button className="btn-primary" onClick={()=>act.mutate({ngoId:n.ngoId,action:'VERIFIED'})}>Verify</button><button className="btn-secondary" onClick={()=>act.mutate({ngoId:n.ngoId,action:'REJECTED'})}>Reject</button></div>}</div>
            {(n.documents||[]).length>0 && <div className="space-y-1 text-sm"><div className="text-slate-400">Verification documents</div>{n.documents.map((d)=><button key={d.key} className="block text-amber-300 underline" type="button" onClick={()=>viewDocument(n.ngoId,d.key)}>{d.fileName || d.key}</button>)}</div>}
          </div>
        ))}
        {(q.data||[]).length===0 && <div className="card text-slate-400">No NGOs in this state.</div>}
      </div>
      {act.isError && <p className="text-rose-400">{act.error.message}</p>}
    </div>
  );
}

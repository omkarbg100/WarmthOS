import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';

export default function VolunteerDashboard() {
  const { user } = useAuth(); const qc = useQueryClient();
  const q = useQuery({ queryKey:['assignments'], queryFn: async()=> (await api.get('/relief/assignments')).data.assignments });
  const setStatus = useMutation({ mutationFn: async ({id,status})=> api.patch(`/relief/assignments/${id}/status`, { status }), onSuccess: ()=> qc.invalidateQueries({queryKey:['assignments']}) });
  const uploadProof = async (assignmentId, file) => { const up = await api.post(`/relief/assignments/${assignmentId}/proof-url`, { fileName:file.name, contentType:file.type||'application/octet-stream' }); await fetch(up.data.uploadUrl,{method:'PUT',headers:{'Content-Type':file.type||'application/octet-stream'},body:file}); alert('Proof uploaded'); };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">My assignments</h1>
          <p className="mt-1 text-sm text-slate-400">Signed in as {user?.email}. Volunteer ID: <span className="text-slate-200">vol_{user?.userId}</span></p>
        </div>
        <Link to="/drives" className="btn-primary">Find a Blanket Run pickup</Link>
      </div>
      <div className="grid gap-4">
        {(q.data||[]).map(a => (
          <div key={a.assignmentId} className="card space-y-3">
            <div className="flex items-center justify-between"><div className="font-semibold">{a.category} delivery</div><span className="rounded bg-slate-800 px-2 py-1 text-xs">{a.status}</span></div>
            <div className="grid gap-2 text-sm text-slate-300 sm:grid-cols-4"><div>Request: {a.requestId}</div><div>Qty: {a.quantity}</div><div>Distance: {a.distanceKm ?? '-'} km</div><div>NGO: {a.ngoId}</div></div>
            <div className="flex flex-wrap gap-2">
              {a.status==='ASSIGNED' && <button className="btn-secondary" onClick={()=>setStatus.mutate({id:a.assignmentId,status:'PICKED_UP'})}>Mark picked up</button>}
              {a.status==='PICKED_UP' && <button className="btn-secondary" onClick={()=>setStatus.mutate({id:a.assignmentId,status:'IN_TRANSIT'})}>Mark in transit</button>}
              {a.status==='IN_TRANSIT' && <button className="btn-primary" onClick={()=>setStatus.mutate({id:a.assignmentId,status:'DELIVERED'})}>Mark delivered</button>}
              <label className="btn-secondary cursor-pointer">Upload proof<input type="file" className="hidden" accept="image/*" onChange={e=>e.target.files?.[0] && uploadProof(a.assignmentId, e.target.files[0])} /></label>
              {!['DELIVERED','CANCELLED'].includes(a.status) && <button className="btn-secondary" onClick={()=>setStatus.mutate({id:a.assignmentId,status:'CANCELLED'})}>Cancel assignment</button>}
            </div>
          </div>
        ))}
        {(q.data||[]).length===0 && <div className="card text-slate-400">No assignments yet.</div>}
      </div>
      {setStatus.isError && <p className="text-rose-400">{setStatus.error.message}</p>}
    </div>
  );
}

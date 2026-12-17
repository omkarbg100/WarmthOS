import { useQuery } from '@tanstack/react-query';
import { api } from '../../config/api';

export default function AdminDashboard() {
  const { data } = useQuery({ queryKey:['overview'], queryFn: async()=> (await api.get('/admin/operations/overview')).data });
  const cards = [['Pending approvals', data?.pending ?? 0], ['Assigned', data?.assigned ?? 0], ['Delivered', data?.delivered ?? 0]];
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Operations overview</h1>
      <div className="grid gap-4 sm:grid-cols-3">{cards.map(([label,value]) => <div key={label} className="card"><div className="text-sm text-slate-400">{label}</div><div className="mt-2 text-3xl font-bold">{value}</div></div>)}</div>
      <div className="card"><h2 className="font-semibold">Human-in-the-loop control</h2><p className="mt-2 text-sm text-slate-300">AI recommends priority and matches. Admins/NGOs validate and approve assignments before dispatch. All decisions are audit logged.</p></div>
    </div>
  );
}

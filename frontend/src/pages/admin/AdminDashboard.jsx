import { useQuery } from '@tanstack/react-query';
import { api } from '../../config/api';

export default function AdminDashboard() {
  const { data } = useQuery({ queryKey:['overview'], queryFn: async()=> (await api.get('/admin/operations/overview')).data });
  const inventory = useQuery({ queryKey:['regional-deficits'], queryFn: async()=> (await api.get('/relief/inventory/summary/regional')).data });
  const lowStockThreshold = 5;
  const regional = {};
  for (const item of inventory.data?.items || []) {
    const key = `${item.region || 'unspecified'} / ${item.category}`;
    regional[key] = regional[key] || { region: item.region || 'unspecified', category: item.category, available: 0, reserved: 0 };
    regional[key].available += item.availableQuantity || 0;
    regional[key].reserved += item.reservedQuantity || 0;
  }
  const deficits = Object.values(regional).map((r)=> ({...r, deficit: Math.max(0, lowStockThreshold - r.available) })).filter((r)=> r.deficit > 0 || r.available <= lowStockThreshold);
  const reservedTotal = (inventory.data?.items || []).reduce((n,i)=>n+(i.reservedQuantity||0),0);
  const cards = [['Pending approvals', data?.pending ?? 0], ['Assigned', data?.assigned ?? 0], ['Delivered', data?.delivered ?? 0], ['Reserved stock', reservedTotal], ['Regional deficits', deficits.length]];
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Operations overview</h1>
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">{cards.map(([label,value]) => <div key={label} className="card"><div className="text-sm text-slate-400">{label}</div><div className="mt-2 text-3xl font-bold">{value}</div></div>)}</div>
      <div className="card overflow-x-auto">
        <h2 className="font-semibold">Regional deficits</h2>
        <table className="mt-4 w-full text-left text-sm"><thead className="text-slate-400"><tr><th className="py-2">Region</th><th>Category</th><th>Available</th><th>Reserved</th><th>Deficit</th></tr></thead>
          <tbody>{deficits.map((r)=><tr key={`${r.region}-${r.category}`} className="border-t border-slate-800"><td className="py-2">{r.region}</td><td>{r.category}</td><td>{r.available}</td><td>{r.reserved}</td><td className="text-amber-300">{r.deficit}</td></tr>)}
          {deficits.length===0 && <tr><td className="py-3 text-slate-400" colSpan="5">No low-stock or deficit regions.</td></tr>}</tbody></table>
      </div>
      <div className="card"><h2 className="font-semibold">Human-in-the-loop control</h2><p className="mt-2 text-sm text-slate-300">AI recommends priority and matches. Admins/NGOs validate and approve assignments before dispatch. All decisions are audit logged.</p></div>
    </div>
  );
}

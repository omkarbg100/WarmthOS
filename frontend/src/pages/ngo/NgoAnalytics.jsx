import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { BarChart3, Package, PieChart as PieIcon, Truck } from 'lucide-react';
import { api } from '../../config/api';
import { useActiveNgo } from '../../hooks/useActiveNgo';
import { titleCase } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatCard from '../../components/portal/StatCard';
import EmptyState from '../../components/portal/EmptyState';

const COLORS = ['#E99A43', '#26966D', '#2563EB', '#7C3AED', '#E11D48', '#64748B', '#0EA5E9'];

function ChartCard({ title, subtitle, children }) {
  return (
    <div className="card">
      <h2 className="text-base font-extrabold text-navy">{title}</h2>
      {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
      <div className="mt-4 h-72">{children}</div>
    </div>
  );
}

export default function NgoAnalytics() {
  const { ngoId, ngo, isLoading: ngoLoading } = useActiveNgo();

  const board = useQuery({
    queryKey: ['board', '', ''],
    queryFn: async () => (await api.get('/relief/blanket-run')).data,
    enabled: Boolean(ngoId),
  });
  const assignments = useQuery({
    queryKey: ['assignments', 'analysis', ngoId],
    queryFn: async () => (await api.get('/relief/assignments', { params: { ngoId } })).data.assignments || [],
    enabled: Boolean(ngoId),
  });
  const inventory = useQuery({
    queryKey: ['inv', ngoId],
    queryFn: async () => (await api.get(`/relief/inventory/${ngoId}`)).data.items || [],
    enabled: Boolean(ngoId),
  });
  const requests = useQuery({
    queryKey: ['ngo-analytics-requests', ngoId],
    queryFn: async () => {
      const recs = (await api.get('/relief/recommendations', { params: { ngoId } })).data.recommendations || [];
      const rows = await Promise.all(recs.map(async (rec) => {
        try { return (await api.get(`/relief/requests/${rec.requestId}`)).data.request; } catch { return null; }
      }));
      return rows.filter(Boolean);
    },
    enabled: Boolean(ngoId),
  });

  const assignmentRows = assignments.data || [];
  const inventoryItems = inventory.data || [];
  const pendingRows = requests.data || [];
  const boardData = board.data;

  const statusData = useMemo(() => {
    const counts = assignmentRows.reduce((acc, item) => {
      acc[item.status] = (acc[item.status] || 0) + 1;
      return acc;
    }, {});
    const order = ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'];
    return order.map((status) => ({ name: titleCase(status), value: counts[status] || 0 })).filter((item) => item.value > 0);
  }, [assignmentRows]);

  const demandByCategory = useMemo(() => {
    const map = new Map();
    pendingRows.forEach((request) => {
      const key = request.assistanceType || 'OTHER';
      map.set(key, (map.get(key) || 0) + 1);
    });
    (boardData?.openNeeds || []).forEach((need) => {
      const key = need.assistanceType || 'OTHER';
      if (!map.has(key)) map.set(key, 0);
    });
    return [...map.entries()].map(([name, value]) => ({ name: titleCase(name), value }));
  }, [pendingRows, boardData]);

  const demandByRegion = useMemo(() => {
    const map = new Map();
    (boardData?.pendingDemand || []).forEach((item) => {
      map.set(item.region || 'Unknown', (map.get(item.region || 'Unknown') || 0) + Number(item.requestedQuantity || 0));
    });
    return [...map.entries()]
      .map(([region, units]) => ({ region, units }))
      .sort((a, b) => b.units - a.units)
      .slice(0, 8);
  }, [boardData]);

  const delivered = assignmentRows.filter((item) => item.status === 'DELIVERED').length;
  const terminal = assignmentRows.filter((item) => ['DELIVERED', 'CANCELLED'].includes(item.status)).length;
  const completionRate = terminal ? Math.round((delivered / terminal) * 100) : 0;
  const stockAvailable = inventoryItems.reduce((sum, item) => sum + Number(item.availableQuantity || 0), 0);
  const stockReserved = inventoryItems.reduce((sum, item) => sum + Number(item.reservedQuantity || 0), 0);
  const lowStock = inventoryItems.filter((item) => Number(item.availableQuantity || 0) <= 5).length;
  const loading = ngoLoading || board.isLoading || assignments.isLoading || inventory.isLoading;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="NGO Analytics"
        title="Response performance"
        subtitle={ngo ? `Demand, dispatch completion, and stock readiness for ${ngo.name}. Metrics are computed from live backend records.` : 'Relief demand and dispatch analytics for your active NGO.'}
        actions={(
          <>
            <Link to="/ngo/blanket-run" className="btn-secondary">Blanket Run board</Link>
            <Link to="/ngo/requests" className="btn-primary">Review requests</Link>
          </>
        )}
      />

      {!ngoLoading && !ngoId && (
        <EmptyState icon={BarChart3} title="No NGO selected" description="Link an organization profile to see its analytics." action={<Link to="/ngo/settings" className="btn-primary">Organization Settings</Link>} />
      )}

      {ngoId && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Dispatch completion" value={`${completionRate}%`} icon={Truck} tone="success" hint={`${delivered} delivered of ${terminal} terminal assignments.`} loading={loading} />
            <StatCard label="Pending review" value={pendingRows.length} icon={PieIcon} tone="accent" hint="Requests recommended to your NGO awaiting a human decision." loading={loading} />
            <StatCard label="Stock available" value={stockAvailable} icon={Package} tone="info" hint={`${stockReserved} reserved · ${lowStock} low-stock line${lowStock === 1 ? '' : 's'}.`} loading={loading} />
            <StatCard label="Open bundles" value={boardData?.summary?.openNeeds ?? 0} icon={BarChart3} tone="indigo" hint={`${boardData?.summary?.activePickups ?? 0} network pickups in progress.`} loading={loading} />
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <ChartCard title="Assignment outcomes" subtitle="All dispatches ever created in your NGO scope, grouped by current status.">
              {statusData.length === 0 ? (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-400">No assignments recorded yet.</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={58} outerRadius={96} paddingAngle={3}>
                      {statusData.map((entry, index) => <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                    <Legend verticalAlign="bottom" iconType="circle" />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </ChartCard>

            <ChartCard title="Pending demand by category" subtitle="Requests currently awaiting review for your NGO, counted by assistance category.">
              {demandByCategory.length === 0 ? (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-400">No pending demand in your queue.</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={demandByCategory} margin={{ top: 8, right: 12, bottom: 6, left: -18 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip />
                    <Bar dataKey="value" name="Requests" radius={[8, 8, 0, 0]}>
                      {demandByCategory.map((entry, index) => <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </ChartCard>

            <ChartCard title="Network demand by region" subtitle="Requested units still pending review across the live Blanket Run board.">
              {demandByRegion.length === 0 ? (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-400">No pending regional demand reported.</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={demandByRegion} margin={{ top: 8, right: 12, bottom: 6, left: -18 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="region" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip />
                    <Bar dataKey="units" name="Requested units" fill="#E99A43" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </ChartCard>

            <div className="card">
              <h2 className="text-base font-extrabold text-navy">Stock vs. pending demand</h2>
              <p className="mt-0.5 text-xs text-slate-500">Compare your available units with pending requests already routed to your NGO.</p>
              <div className="mt-4 space-y-3">
                {pendingRows.length === 0 && <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-400">No pending demand to compare.</p>}
                {[...new Set(pendingRows.map((request) => request.assistanceType))].map((category) => {
                  const requested = pendingRows.filter((request) => request.assistanceType === category).reduce((sum, request) => sum + Number(request.quantity || 0), 0);
                  const item = inventoryItems.find((row) => row.category === category);
                  const available = Number(item?.availableQuantity || 0);
                  const coverage = requested ? Math.min(100, Math.round((available / requested) * 100)) : 100;
                  const short = available < requested;
                  return (
                    <div key={category}>
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="font-semibold text-navy">{titleCase(category)}</span>
                        <span className={short ? 'font-semibold text-rose-600' : 'font-semibold text-verified'}>{available} available / {requested} requested</span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full rounded-full ${short ? 'bg-rose-400' : 'bg-verified'}`} style={{ width: `${coverage}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

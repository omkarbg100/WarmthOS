import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  Activity, AlertTriangle, BarChart3, CheckCircle2, MapPin, Package, PieChart as PieIcon, RefreshCw, ShieldCheck, Users,
} from 'lucide-react';
import { api } from '../../config/api';
import { formatDate, statusLabel, titleCase } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatCard from '../../components/portal/StatCard';
import EmptyState from '../../components/portal/EmptyState';

const COLORS = ['#E99A43', '#26966D', '#2563EB', '#7C3AED', '#E11D48', '#64748B', '#0EA5E9', '#F59E0B'];

function ChartCard({ title, subtitle, empty, children }) {
  return (
    <div className="card">
      <h2 className="text-base font-extrabold text-navy">{title}</h2>
      {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
      <div className="mt-4 h-72">
        {empty ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 text-center text-sm text-slate-400">{empty}</div>
        ) : children}
      </div>
    </div>
  );
}

export default function PlatformAnalytics() {
  const intelligence = useQuery({
    queryKey: ['intelligence'],
    queryFn: async () => (await api.get('/admin/intelligence')).data,
    refetchInterval: 60000,
  });
  const overview = useQuery({
    queryKey: ['overview'],
    queryFn: async () => (await api.get('/admin/operations/overview')).data,
    refetchInterval: 60000,
  });
  const assignments = useQuery({
    queryKey: ['assignments', 'ADMIN', 'analytics'],
    queryFn: async () => (await api.get('/relief/assignments')).data.assignments || [],
    refetchInterval: 60000,
  });

  const data = intelligence.data || {};
  const requests = data.requests || [];
  const ngos = data.ngos || [];
  const volunteers = data.volunteers || [];
  const assignmentRows = assignments.data || [];
  const loading = intelligence.isLoading || overview.isLoading || assignments.isLoading;

  const statusData = useMemo(() => {
    const counts = requests.reduce((acc, item) => {
      acc[item.status] = (acc[item.status] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(counts)
      .map(([status, value]) => ({ name: statusLabel(status), value }))
      .sort((a, b) => b.value - a.value);
  }, [requests]);

  const urgencyData = useMemo(() => {
    const order = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
    const counts = requests.reduce((acc, item) => {
      acc[item.urgency || 'MEDIUM'] = (acc[item.urgency || 'MEDIUM'] || 0) + 1;
      return acc;
    }, {});
    return order.map((urgency) => ({ name: titleCase(urgency), requests: counts[urgency] || 0 })).filter((item) => item.requests > 0);
  }, [requests]);

  const categoryData = useMemo(() => {
    const counts = requests.reduce((acc, item) => {
      const key = item.assistanceType || 'OTHER';
      acc[key] = acc[key] || { requests: 0, units: 0 };
      acc[key].requests += 1;
      acc[key].units += Number(item.quantity || 0);
      return acc;
    }, {});
    return Object.entries(counts)
      .map(([category, value]) => ({ name: titleCase(category), requests: value.requests, units: value.units }))
      .sort((a, b) => b.requests - a.requests);
  }, [requests]);

  const regionData = useMemo(() => {
    const counts = requests.reduce((acc, item) => {
      const key = item.region || 'Unknown';
      acc[key] = acc[key] || { requests: 0, units: 0, delivered: 0 };
      acc[key].requests += 1;
      acc[key].units += Number(item.quantity || 0);
      if (item.status === 'DELIVERED') acc[key].delivered += 1;
      return acc;
    }, {});
    return Object.entries(counts)
      .map(([region, value]) => ({ region, ...value }))
      .sort((a, b) => b.requests - a.requests || b.units - a.units)
      .slice(0, 9);
  }, [requests]);

  const assignmentStatusData = useMemo(() => {
    const counts = assignmentRows.reduce((acc, item) => {
      acc[item.status] = (acc[item.status] || 0) + 1;
      return acc;
    }, {});
    return ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED']
      .map((status) => ({ name: statusLabel(status), value: counts[status] || 0 }))
      .filter((item) => item.value > 0);
  }, [assignmentRows]);

  const ngoStatusData = useMemo(() => {
    const counts = ngos.reduce((acc, item) => {
      const key = item.verificationStatus || 'PENDING';
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});
    return ['VERIFIED', 'PENDING', 'REJECTED'].map((status) => ({ name: statusLabel(status), value: counts[status] || 0 })).filter((item) => item.value > 0);
  }, [ngos]);

  const roleData = useMemo(() => ['CITIZEN', 'VOLUNTEER', 'NGO', 'ADMIN'].map((role) => ({
    name: titleCase(role) === 'Ngo' ? 'NGO' : titleCase(role),
    users: Number(data.roleCounts?.[role] || 0),
  })), [data.roleCounts]);

  const activeRequests = requests.filter((item) => !['DELIVERED', 'REJECTED', 'CANCELLED'].includes(item.status));
  const highPriorityActive = activeRequests.filter((item) => ['CRITICAL', 'HIGH'].includes(item.urgency));
  const deliveredAssignments = assignmentRows.filter((item) => item.status === 'DELIVERED').length;
  const terminalAssignments = assignmentRows.filter((item) => ['DELIVERED', 'CANCELLED'].includes(item.status)).length;
  const completionRate = terminalAssignments ? Math.round((deliveredAssignments / terminalAssignments) * 100) : 0;
  const availableVolunteers = volunteers.filter((item) => item.availability === 'AVAILABLE' && !item.isReserved).length;
  const verifiedNgos = ngos.filter((item) => item.verificationStatus === 'VERIFIED').length;
  const stock = data.stock || [];
  const stockAvailable = stock.reduce((sum, item) => sum + Number(item.availableQuantity ?? item.available ?? 0), 0);
  const stockReserved = stock.reduce((sum, item) => sum + Number(item.reservedQuantity ?? item.reserved ?? 0), 0);

  const refresh = () => {
    intelligence.refetch();
    overview.refetch();
    assignments.refetch();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform Analytics"
        title="Network performance at a glance"
        subtitle="Demand, urgency, delivery completion, volunteer capacity, NGO verification, and stock health computed live from platform records. Charts describe activity; they do not approve or prioritize any request automatically."
        actions={(
          <>
            <Link to="/admin/intelligence" className="btn-secondary">Regional intelligence</Link>
            <button type="button" className="btn-primary" onClick={refresh} disabled={intelligence.isFetching || assignments.isFetching || overview.isFetching}>
              <RefreshCw size={14} className={intelligence.isFetching || assignments.isFetching ? 'animate-spin' : ''} /> Refresh analytics
            </button>
          </>
        )}
      />

      {intelligence.error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load analytics: {intelligence.error.message}</div>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total requests" value={requests.length} icon={MapPin} tone="info" hint={`${activeRequests.length} still active across all stages.`} loading={loading} />
        <StatCard label="Dispatch completion" value={`${completionRate}%`} icon={CheckCircle2} tone="success" hint={`${deliveredAssignments} delivered of ${terminalAssignments} terminal assignment(s).`} loading={loading} />
        <StatCard label="High / critical active" value={highPriorityActive.length} icon={AlertTriangle} tone="accent" hint="Active requests rated high or critical urgency." loading={loading} />
        <StatCard label="Verified NGOs" value={verifiedNgos} icon={ShieldCheck} tone="indigo" hint={`${ngos.length - verifiedNgos} pending or rejected organizations.`} loading={loading} />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Available volunteers" value={availableVolunteers} icon={Users} tone="success" hint={`${volunteers.length} volunteer profile(s) · ${volunteers.filter((item) => item.isReserved).length} reserved.`} loading={loading} />
        <StatCard label="Available stock" value={stockAvailable} icon={Package} tone="info" hint={`${stockReserved} units reserved for approved bundles.`} loading={loading} />
        <StatCard label="Pending approvals" value={(data.overview?.pending) ?? 0} icon={Activity} tone="accent" hint={`${(data.overview?.openForClaim) ?? 0} bundle(s) open for volunteer claim.`} loading={loading} />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard title="Requests by status" subtitle="Current lifecycle state of every request on the platform." empty={statusData.length === 0 ? 'No request records yet.' : ''}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={58} outerRadius={96} paddingAngle={3}>
                {statusData.map((entry, index) => <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />)}
              </Pie>
              <Tooltip />
              <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: 11 }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Assignment outcomes" subtitle="Dispatch records grouped by delivery status. Cancelled deliveries release reserved stock." empty={assignmentStatusData.length === 0 ? 'No assignments created yet.' : ''}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={assignmentStatusData} margin={{ top: 8, right: 12, bottom: 6, left: -18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip />
              <Bar dataKey="value" name="Assignments" radius={[8, 8, 0, 0]}>
                {assignmentStatusData.map((entry, index) => <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Requests by assistance category" subtitle="Number of requests received per category." empty={categoryData.length === 0 ? 'No category demand recorded yet.' : ''}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={categoryData} margin={{ top: 8, right: 12, bottom: 6, left: -18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip />
              <Bar dataKey="requests" name="Requests" fill="#E99A43" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Requests by urgency" subtitle="Urgency levels across all submitted requests. Urgency guides human prioritization." empty={urgencyData.length === 0 ? 'No urgency data yet.' : ''}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={urgencyData} margin={{ top: 8, right: 12, bottom: 6, left: -18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip />
              <Bar dataKey="requests" name="Requests" radius={[8, 8, 0, 0]}>
                {urgencyData.map((entry, index) => <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Demand by region" subtitle="Top regions by request count." empty={regionData.length === 0 ? 'No regional request data yet.' : ''}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={regionData} margin={{ top: 8, right: 12, bottom: 6, left: -18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="region" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="requests" name="Requests" fill="#2563EB" radius={[8, 8, 0, 0]} />
              <Bar dataKey="delivered" name="Delivered" fill="#26966D" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="NGO verification mix" subtitle="Organizations by verification state; only verified NGOs appear on public maps." empty={ngoStatusData.length === 0 ? 'No NGOs registered yet.' : ''}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={ngoStatusData} dataKey="value" nameKey="name" outerRadius={94} label={(entry) => `${entry.name}: ${entry.value}`}>
                {ngoStatusData.map((entry, index) => <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />)}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <section className="table-shell">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><BarChart3 size={17} className="text-accent" /> Regional summary</h2>
              <p className="mt-0.5 text-xs text-slate-500">Requests, units, and delivered outcomes by region.</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table>
              <thead><tr><th>Region</th><th>Requests</th><th>Units requested</th><th>Delivered</th><th>Delivery share</th></tr></thead>
              <tbody>
                {regionData.map((row) => {
                  const rate = row.requests ? Math.round((row.delivered / row.requests) * 100) : 0;
                  return (
                    <tr key={row.region}>
                      <td className="font-semibold text-navy">{row.region}</td>
                      <td>{row.requests}</td>
                      <td>{row.units}</td>
                      <td>{row.delivered}</td>
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-verified" style={{ width: `${rate}%` }} /></div>
                          <span className="text-xs font-semibold text-slate-600">{rate}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {regionData.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-xs text-slate-400">No regional data available.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <aside className="card">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><PieIcon size={17} className="text-accent" /> Platform user mix</h2>
          <p className="mt-0.5 text-xs text-slate-500">Registered accounts by workspace role.</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={roleData} margin={{ top: 8, right: 12, bottom: 6, left: -18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Bar dataKey="users" name="Accounts" radius={[8, 8, 0, 0]}>
                  {roleData.map((entry, index) => <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-400">Generated {formatDate(data.generatedAt)}. Data refreshes every minute; use Refresh analytics for an immediate update.</p>
        </aside>
      </div>

      {!loading && requests.length === 0 && (
        <EmptyState icon={BarChart3} title="No platform activity to analyze yet" description="Analytics will populate once citizens submit requests and organizations begin operating on WarmthOS." />
      )}
    </div>
  );
}

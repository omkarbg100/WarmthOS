import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight, CheckCircle2, ClipboardCheck, Clock3, MapPin, Truck, Upload,
} from 'lucide-react';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { useActiveNgo } from '../../hooks/useActiveNgo';
import { formatTime, statusLabel, statusTone, timeAgo, titleCase } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatusBadge from '../../components/portal/StatusBadge';
import StatCard from '../../components/portal/StatCard';
import EmptyState from '../../components/portal/EmptyState';
import Drawer from '../../components/portal/Drawer';
import LiveReliefMap from '../../components/portal/LiveReliefMap';

const NEXT_STATUS = { ASSIGNED: 'PICKED_UP', PICKED_UP: 'IN_TRANSIT', IN_TRANSIT: 'DELIVERED' };
const NEXT_LABEL = { PICKED_UP: 'Mark picked up', IN_TRANSIT: 'Mark in transit', DELIVERED: 'Mark delivered' };
const ACTIVE = ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'];
const TERMINAL = ['DELIVERED', 'CANCELLED'];

export default function AssignmentsPage({ mode = 'default' }) {
  const { user } = useAuth();
  const role = user?.role;
  const isVolunteer = role === 'VOLUNTEER';
  const isHistoryView = mode === 'history';
  const { ngoId, ngo, isLoading: ngoLoading } = useActiveNgo();
  const qc = useQueryClient();
  const [filter, setFilter] = useState(isVolunteer && !isHistoryView ? 'ACTIVE' : 'ALL');
  const [selectedId, setSelectedId] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [proofFile, setProofFile] = useState(null);
  const [proofBusy, setProofBusy] = useState(false);

  const assignments = useQuery({
    queryKey: ['assignments', role, role === 'NGO' ? ngoId : 'self'],
    queryFn: async () => {
      const params = role === 'NGO' && ngoId ? { ngoId } : {};
      return (await api.get('/relief/assignments', { params })).data.assignments || [];
    },
    enabled: isVolunteer || role === 'ADMIN' || (role === 'NGO' && Boolean(ngoId) && !ngoLoading),
    refetchInterval: 30000,
  });

  const rows = useMemo(() => {
    const all = assignments.data || [];
    return isHistoryView ? all.filter((item) => TERMINAL.includes(item.status)) : all;
  }, [assignments.data, isHistoryView]);

  const tabs = useMemo(() => {
    if (isHistoryView) {
      return [
        { key: 'ALL', label: 'All history', count: rows.length },
        { key: 'DELIVERED', label: 'Delivered', count: rows.filter((item) => item.status === 'DELIVERED').length },
        { key: 'CANCELLED', label: 'Cancelled', count: rows.filter((item) => item.status === 'CANCELLED').length },
      ];
    }
    if (isVolunteer) {
      return [
        { key: 'ACTIVE', label: 'Active', count: rows.filter((item) => ACTIVE.includes(item.status)).length },
        ...ACTIVE.map((status) => ({ key: status, label: statusLabel(status), count: rows.filter((item) => item.status === status).length })),
      ];
    }
    return [
      { key: 'ALL', label: 'All', count: rows.length },
      ...['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'].map((status) => ({
        key: status, label: statusLabel(status), count: rows.filter((item) => item.status === status).length,
      })),
    ];
  }, [rows, isHistoryView, isVolunteer]);

  const filtered = useMemo(() => {
    if (filter === 'ALL') return rows;
    if (filter === 'ACTIVE') return rows.filter((item) => ACTIVE.includes(item.status));
    return rows.filter((item) => item.status === filter);
  }, [rows, filter]);

  const selected = (assignments.data || []).find((item) => item.assignmentId === selectedId) || null;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['assignments'] });
    qc.invalidateQueries({ queryKey: ['notifications'] });
    qc.invalidateQueries({ queryKey: ['board'] });
    qc.invalidateQueries({ queryKey: ['ngo-requests'] });
    qc.invalidateQueries({ queryKey: ['intelligence'] });
    qc.invalidateQueries({ queryKey: ['overview'] });
  };

  const advance = useMutation({
    mutationFn: async ({ assignmentId, status }) => (await api.patch(`/relief/assignments/${assignmentId}/status`, { status })).data.assignment,
    onSuccess: (updated) => {
      setNotice(`Assignment marked ${statusLabel(updated.status)}.`);
      setError('');
      invalidate();
    },
    onError: (err) => { setError(err.message); setNotice(''); },
  });

  const uploadProof = async (event) => {
    event.preventDefault();
    if (!proofFile || !selected) return;
    setProofBusy(true);
    setError('');
    try {
      const { data } = await api.post(`/relief/assignments/${selected.assignmentId}/proof-url`, {
        fileName: proofFile.name,
        contentType: proofFile.type || 'application/octet-stream',
      });
      const response = await fetch(data.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': proofFile.type || 'application/octet-stream' },
        body: proofFile,
      });
      if (!response.ok) throw new Error(`Proof upload failed (${response.status})`);
      setProofFile(null);
      setNotice('Delivery proof uploaded.');
      invalidate();
    } catch (err) {
      setError(err.message);
    } finally {
      setProofBusy(false);
    }
  };

  const title = isHistoryView ? 'Delivery history' : isVolunteer ? 'My assignments' : 'Assignments';
  const subtitle = isHistoryView
    ? 'Completed and cancelled deliveries from your volunteer work. Proof files and timestamps are preserved by the backend.'
    : isVolunteer
      ? 'Active pickup and delivery tasks assigned to you. Progress each step so the coordination team and citizen see live status.'
      : ngo
        ? `Dispatches currently owned by ${ngo.name}. NGO coordinators monitor progress here; volunteers advance field status.`
        : 'Monitor approved relief assignments and their delivery progress.';
  const totalActive = (assignments.data || []).filter((item) => ACTIVE.includes(item.status)).length;
  const totalDelivered = (assignments.data || []).filter((item) => item.status === 'DELIVERED').length;
  const totalInTransit = (assignments.data || []).filter((item) => item.status === 'IN_TRANSIT').length;
  const loading = assignments.isLoading || (role === 'NGO' && ngoLoading);

  const markers = selected ? [
    ...(selected.pickup?.latitude != null && selected.pickup?.longitude != null ? [{
      id: 'pickup', kind: 'pickup', latitude: selected.pickup.latitude, longitude: selected.pickup.longitude,
      title: 'Pickup', subtitle: selected.pickup.name || 'Pickup point',
    }] : []),
    ...(selected.dropoff?.latitude != null && selected.dropoff?.longitude != null ? [{
      id: 'dropoff', kind: 'dropoff', latitude: selected.dropoff.latitude, longitude: selected.dropoff.longitude,
      title: 'Delivery point', subtitle: selected.dropoff.name || 'Dropoff area',
    }] : []),
  ] : [];
  const routes = markers.length > 1 ? [{
    id: selected.assignmentId,
    label: `${titleCase(selected.category)} delivery route`,
    positions: [[selected.pickup.latitude, selected.pickup.longitude], [selected.dropoff.latitude, selected.dropoff.longitude]],
  }] : [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isHistoryView ? 'Completed work' : isVolunteer ? 'Field operations' : 'Dispatch monitoring'}
        title={title}
        subtitle={subtitle}
        actions={(
          <>
            {isVolunteer && !isHistoryView && <Link to="/volunteer/tasks" className="btn-secondary">Find more tasks</Link>}
            {isVolunteer && isHistoryView && <Link to="/volunteer/assignments" className="btn-secondary">Active assignments</Link>}
            {role === 'NGO' && <Link to="/ngo/blanket-run" className="btn-secondary">Blanket Run board</Link>}
            <button type="button" className="btn-secondary" onClick={() => assignments.refetch()} disabled={assignments.isFetching}>{assignments.isFetching ? 'Refreshing…' : 'Refresh'}</button>
          </>
        )}
      />

      {notice && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">{notice}</div>}
      {error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>}
      {assignments.error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load assignments: {assignments.error.message}</div>}

      {!isHistoryView && (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Active assignments" value={totalActive} icon={Truck} tone="info" hint="Assigned, picked up, or in transit." loading={loading} />
          <StatCard label="In transit" value={totalInTransit} icon={MapPin} tone="accent" hint="On the way to delivery points." loading={loading} />
          <StatCard label="Delivered" value={totalDelivered} icon={CheckCircle2} tone="success" hint="Completed with backend status history." loading={loading} />
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${filter === tab.key ? 'bg-navy text-white' : 'text-slate-500 hover:bg-slate-50 hover:text-navy'}`}
          >
            {tab.label}
            <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${filter === tab.key ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-500'}`}>{tab.count}</span>
          </button>
        ))}
      </div>

      {loading && <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
      {!loading && filtered.length === 0 && (
        <EmptyState
          icon={ClipboardCheck}
          title={isHistoryView ? 'No completed deliveries yet' : 'No assignments in this view'}
          description={isHistoryView
            ? 'Delivered and cancelled tasks will appear here after you progress an assignment.'
            : isVolunteer
              ? 'Claim an open bundle from Available Tasks or wait for an NGO to assign one to you.'
              : 'Approved requests will create assignments. Review incoming requests to dispatch the next one.'}
          action={isVolunteer && !isHistoryView ? <Link to="/volunteer/tasks" className="btn-primary">Browse available tasks</Link> : (role === 'NGO' && !isHistoryView ? <Link to="/ngo/requests" className="btn-primary">Review requests</Link> : null)}
        />
      )}

      {!loading && filtered.length > 0 && (
        <div className="table-shell">
          <table>
            <thead>
              <tr>
                <th>Assignment</th><th>Relief bundle</th><th>Route</th>
                {!isVolunteer && <th>Volunteer</th>}
                <th>Status</th><th>Updated</th><th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const next = NEXT_STATUS[item.status];
                return (
                  <tr key={item.assignmentId}>
                    <td>
                      <p className="font-mono text-[11px] font-semibold text-navy">{item.assignmentId.slice(0, 16)}…</p>
                      <p className="mt-0.5 font-mono text-[10px] text-slate-400">{item.requestId}</p>
                    </td>
                    <td>
                      <p className="font-semibold text-navy">{titleCase(item.category)} · {item.quantity} units</p>
                      <p className="text-xs text-slate-500">{titleCase(item.ngoId)}</p>
                    </td>
                    <td>
                      <p className="text-xs font-medium text-slate-700">{item.pickup?.name || 'Pickup TBD'} <ArrowRight size={11} className="mx-0.5 inline text-slate-400" /> {item.dropoff?.name || 'Dropoff'}</p>
                      <p className="text-[11px] text-slate-400">{item.distanceKm != null ? `${item.distanceKm} km` : 'Distance unavailable'}</p>
                    </td>
                    {!isVolunteer && (
                      <td>
                        <p className="text-sm font-medium text-navy">{item.volunteerName || item.volunteerId}</p>
                        <p className="font-mono text-[10px] text-slate-400">{item.volunteerId}</p>
                      </td>
                    )}
                    <td><StatusBadge tone={statusTone(item.status)} dot>{statusLabel(item.status)}</StatusBadge></td>
                    <td className="whitespace-nowrap text-xs text-slate-400">{timeAgo(item.updatedAt || item.createdAt)}</td>
                    <td>
                      <div className="flex items-center justify-end gap-1.5">
                        {isVolunteer && next && (
                          <button
                            type="button"
                            className="btn-primary btn-xs"
                            disabled={advance.isPending}
                            onClick={() => advance.mutate({ assignmentId: item.assignmentId, status: next })}
                          >
                            {NEXT_LABEL[next]}
                          </button>
                        )}
                        <button type="button" className="btn-secondary btn-xs" onClick={() => { setSelectedId(item.assignmentId); setProofFile(null); }}>View</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelectedId('')}
        eyebrow={selected ? selected.assignmentId : ''}
        title={selected ? `${titleCase(selected.category)} delivery` : ''}
        width="max-w-2xl"
      >
        {selected && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={statusTone(selected.status)} dot>{statusLabel(selected.status)}</StatusBadge>
              <StatusBadge tone="slate">{selected.quantity} units</StatusBadge>
              {selected.distanceKm != null && <StatusBadge tone="slate">{selected.distanceKm} km route</StatusBadge>}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="card-muted">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Pickup</p>
                <p className="mt-1 text-sm font-semibold text-navy">{selected.pickup?.name || 'Pickup point not set'}</p>
                <p className="mt-1 text-xs text-slate-500">{selected.pickup?.latitude != null ? `${selected.pickup.latitude}, ${selected.pickup.longitude}` : ''}</p>
              </div>
              <div className="card-muted">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Dropoff</p>
                <p className="mt-1 text-sm font-semibold text-navy">{selected.dropoff?.name || 'Dropoff area not set'}</p>
                <p className="mt-1 text-xs text-slate-500">{selected.dropoff?.latitude != null ? `${selected.dropoff.latitude}, ${selected.dropoff.longitude}` : ''}</p>
              </div>
            </div>

            {markers.length > 0 && (
              <LiveReliefMap markers={markers} routes={routes} height="250px" showControls={false} showLegend={false} />
            )}

            <div className="card-muted">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Volunteer & timeline</p>
              <p className="mt-1 text-sm font-semibold text-navy">{selected.volunteerName || selected.volunteerId}</p>
              <div className="mt-3 space-y-2">
                {(selected.events || []).map((event, index) => (
                  <div key={`${event.status}-${event.at}-${index}`} className="flex items-center justify-between gap-3 text-xs">
                    <span className="flex items-center gap-2 font-medium text-slate-700"><Clock3 size={12} className="text-slate-400" /> {statusLabel(event.status)}</span>
                    <span className="text-slate-400">{formatTime(event.at)}</span>
                  </div>
                ))}
              </div>
            </div>

            {selected.proofKeys?.length > 0 && (
              <div>
                <p className="label">Uploaded proof files</p>
                <div className="space-y-1.5">
                  {selected.proofKeys.map((key) => <p key={key} className="truncate rounded-lg bg-canvas px-3 py-2 font-mono text-[11px] text-slate-600">{key}</p>)}
                </div>
              </div>
            )}

            {isVolunteer && selected.status !== 'CANCELLED' && (
              <div className="card-flat space-y-3">
                <h3 className="text-sm font-bold text-navy">Field actions</h3>
                {NEXT_STATUS[selected.status] && (
                  <button
                    type="button"
                    className="btn-primary w-full"
                    disabled={advance.isPending}
                    onClick={() => advance.mutate({ assignmentId: selected.assignmentId, status: NEXT_STATUS[selected.status] })}
                  >
                    {NEXT_LABEL[NEXT_STATUS[selected.status]]} <ArrowRight size={15} />
                  </button>
                )}
                {selected.status === 'IN_TRANSIT' && (
                  <p className="text-[11px] leading-relaxed text-slate-500">Marking delivered fulfills reserved inventory, notifies the citizen, and closes the assignment.</p>
                )}
                {ACTIVE.includes(selected.status) && (
                  <button
                    type="button"
                    className="btn-danger w-full"
                    disabled={advance.isPending}
                    onClick={() => { if (window.confirm('Cancel this delivery? Reserved stock will be released.')) advance.mutate({ assignmentId: selected.assignmentId, status: 'CANCELLED' }); }}
                  >
                    Cancel delivery
                  </button>
                )}
              </div>
            )}

            {isVolunteer && (
              <form className="card-flat space-y-2.5" onSubmit={uploadProof}>
                <h3 className="flex items-center gap-2 text-sm font-bold text-navy"><Upload size={15} /> Delivery proof</h3>
                <input className="input file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-slate-600" type="file" accept="image/*,.pdf" onChange={(event) => setProofFile(event.target.files?.[0] || null)} />
                <button type="submit" className="btn-secondary w-full" disabled={!proofFile || proofBusy}>{proofBusy ? 'Uploading proof…' : 'Upload proof file'}</button>
                <p className="text-[11px] text-slate-400">Photos or signed delivery slips help resolve disputes. Files are stored under the assignment proof prefix.</p>
              </form>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}

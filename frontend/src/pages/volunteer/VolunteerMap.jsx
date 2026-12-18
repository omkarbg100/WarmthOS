import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, Navigation, Package, Truck } from 'lucide-react';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { statusLabel, statusTone, timeAgo, titleCase } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import LiveReliefMap from '../../components/portal/LiveReliefMap';
import StatusBadge from '../../components/portal/StatusBadge';
import EmptyState from '../../components/portal/EmptyState';

const ACTIVE = ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'];

export default function VolunteerMap() {
  const { user } = useAuth();
  const [showHistory, setShowHistory] = useState(false);
  const [selectedId, setSelectedId] = useState('');

  const profile = useQuery({
    queryKey: ['volunteer-profile', user?.userId],
    queryFn: async () => (await api.get('/auth/volunteers/me')).data.volunteer || null,
  });
  const assignments = useQuery({
    queryKey: ['assignments', 'VOLUNTEER', 'self'],
    queryFn: async () => (await api.get('/relief/assignments')).data.assignments || [],
    refetchInterval: 30000,
  });

  const rows = assignments.data || [];
  const active = rows.filter((item) => ACTIVE.includes(item.status));
  const visible = showHistory ? rows : active;
  const selected = visible.find((item) => item.assignmentId === selectedId) || null;

  const markers = useMemo(() => {
    const list = [];
    for (const item of visible) {
      if (item.pickup?.latitude != null && item.pickup?.longitude != null) {
        list.push({
          id: `${item.assignmentId}-pickup`,
          kind: 'pickup',
          latitude: item.pickup.latitude,
          longitude: item.pickup.longitude,
          title: `Pickup · ${titleCase(item.category)}`,
          subtitle: item.pickup.name || 'Pickup point',
          detail: `${item.quantity} units · ${statusLabel(item.status)}`,
        });
      }
      if (item.dropoff?.latitude != null && item.dropoff?.longitude != null) {
        list.push({
          id: `${item.assignmentId}-dropoff`,
          kind: 'dropoff',
          latitude: item.dropoff.latitude,
          longitude: item.dropoff.longitude,
          title: `Dropoff · ${titleCase(item.category)}`,
          subtitle: item.dropoff.name || 'Dropoff area',
          detail: `${item.quantity} units · ${statusLabel(item.status)}`,
        });
      }
    }
    const volunteer = profile.data;
    if (volunteer?.latitude != null && volunteer?.longitude != null) {
      list.push({
        id: 'me',
        kind: 'volunteer',
        latitude: volunteer.latitude,
        longitude: volunteer.longitude,
        title: `${volunteer.name || 'You'} · your location`,
        subtitle: `${volunteer.region || 'Region not set'} · ${statusLabel(volunteer.availability)}`,
        detail: 'Use this as your starting point for the next pickup.',
        radius: 9,
      });
    }
    return list;
  }, [visible, profile.data]);

  const routes = useMemo(() => visible
    .filter((item) => item.pickup?.latitude != null && item.pickup?.longitude != null && item.dropoff?.latitude != null && item.dropoff?.longitude != null)
    .map((item) => ({
      id: item.assignmentId,
      label: `${titleCase(item.category)} · ${item.quantity} units`,
      subtitle: `${statusLabel(item.status)}${item.distanceKm != null ? ` · ${item.distanceKm} km` : ''}`,
      positions: [[item.pickup.latitude, item.pickup.longitude], [item.dropoff.latitude, item.dropoff.longitude]],
      color: item.status === 'DELIVERED' ? '#94A3B8' : item.status === 'CANCELLED' ? '#E11D48' : '#7C3AED',
      dashed: ['DELIVERED', 'CANCELLED'].includes(item.status),
    })), [visible]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Delivery Map"
        title="Your routes & destinations"
        subtitle="Assigned pickup and delivery routes drawn on a shared OpenStreetMap view. Select a route or pin to inspect the task."
        actions={(
          <>
            <Link to="/volunteer/assignments" className="btn-primary">Manage assignments</Link>
            <button type="button" className="btn-secondary" onClick={() => assignments.refetch()} disabled={assignments.isFetching}>{assignments.isFetching ? 'Refreshing…' : 'Refresh routes'}</button>
          </>
        )}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex gap-1.5">
          <button type="button" onClick={() => { setShowHistory(false); setSelectedId(''); }} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${!showHistory ? 'bg-navy text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'}`}>Active routes ({active.length})</button>
          <button type="button" onClick={() => { setShowHistory(true); setSelectedId(''); }} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${showHistory ? 'bg-navy text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'}`}>All assignments ({rows.length})</button>
        </div>
        <p className="flex items-center gap-1.5 text-[11px] text-slate-400"><Navigation size={12} /> Routes are straight-line previews; follow real road directions for travel.</p>
      </div>

      {assignments.error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load assignments: {assignments.error.message}</div>}

      {assignments.isLoading ? (
        <div className="h-[540px] animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : !assignments.error && visible.length === 0 ? (
        <EmptyState icon={MapPin} title="No routes to show" description={showHistory ? 'You have no assignments on record yet.' : 'Claim an open task or wait for an NGO assignment. Your pickup and dropoff route will appear here.'} action={<Link to="/volunteer/tasks" className="btn-primary">Find available tasks</Link>} />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
          <LiveReliefMap
            markers={markers}
            routes={routes}
            center={profile.data?.latitude != null ? [profile.data.latitude, profile.data.longitude] : undefined}
            height="560px"
            onSelect={(marker) => {
              const assignmentId = String(marker.id || '').replace(/-pickup$|-dropoff$/, '');
              if (assignmentId && assignmentId !== 'me') setSelectedId(assignmentId);
            }}
            emptyMessage="No mapped pickup or dropoff coordinates yet."
          />

          <aside className="space-y-4">
            {selected ? (
              <div className="card space-y-3">
                <p className="eyebrow">Selected route</p>
                <h2 className="text-base font-extrabold text-navy">{titleCase(selected.category)} · {selected.quantity} units</h2>
                <StatusBadge tone={statusTone(selected.status)} dot>{statusLabel(selected.status)}</StatusBadge>
                <div className="space-y-2 rounded-xl bg-canvas p-3 text-xs text-slate-600">
                  <p><span className="font-semibold text-navy">Pickup:</span> {selected.pickup?.name || '—'}</p>
                  <p><span className="font-semibold text-navy">Dropoff:</span> {selected.dropoff?.name || '—'}</p>
                  <p><span className="font-semibold text-navy">Distance:</span> {selected.distanceKm != null ? `${selected.distanceKm} km` : '—'}</p>
                  <p><span className="font-semibold text-navy">Updated:</span> {timeAgo(selected.updatedAt || selected.createdAt)}</p>
                </div>
                <Link to="/volunteer/assignments" className="btn-primary w-full">Open assignment <ArrowRight size={14} /></Link>
              </div>
            ) : (
              <div className="card">
                <p className="eyebrow">Route guide</p>
                <h2 className="mt-1 text-base font-extrabold text-navy">Reading the map</h2>
                <div className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
                  <p><strong className="text-navy">Purple pins</strong> mark pickup points; <strong className="text-navy">green pins</strong> mark delivery points.</p>
                  <p><strong className="text-navy">Blue pin</strong> is your saved volunteer location.</p>
                  <p>Solid purple lines are active routes. Dashed lines are completed or cancelled history when visible.</p>
                </div>
              </div>
            )}

            <div className="card">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy"><Truck size={15} /> Active routes</h3>
              <div className="mt-3 space-y-2">
                {active.length === 0 && <p className="text-xs text-slate-400">No active assignments.</p>}
                {active.map((item) => (
                  <button key={item.assignmentId} type="button" onClick={() => setSelectedId(item.assignmentId)} className={`w-full rounded-xl border p-3 text-left transition ${selectedId === item.assignmentId ? 'border-accent bg-orange-50/60' : 'border-slate-200 hover:border-slate-300'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-navy">{titleCase(item.category)} · {item.quantity}</span>
                      <StatusBadge tone={statusTone(item.status)}>{statusLabel(item.status)}</StatusBadge>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-slate-500">{item.pickup?.name || 'Pickup'} → {item.dropoff?.name || 'Dropoff'}</p>
                  </button>
                ))}
              </div>
              <Link to="/volunteer/tasks" className="btn-secondary mt-3 w-full"><Package size={14} /> Find more tasks</Link>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

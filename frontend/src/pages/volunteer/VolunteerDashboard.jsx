import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight, CheckCircle2, ClipboardList, HeartHandshake, Map, Package, Truck, UserCircle,
} from 'lucide-react';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { statusLabel, statusTone, timeAgo, titleCase, urgencyTone } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatCard from '../../components/portal/StatCard';
import StatusBadge from '../../components/portal/StatusBadge';
import EmptyState from '../../components/portal/EmptyState';
import LiveReliefMap from '../../components/portal/LiveReliefMap';

export default function VolunteerDashboard() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const profile = useQuery({
    queryKey: ['volunteer-profile', user?.userId],
    queryFn: async () => (await api.get('/auth/volunteers/me')).data.volunteer || null,
  });
  const assignments = useQuery({
    queryKey: ['assignments', 'VOLUNTEER', 'self'],
    queryFn: async () => (await api.get('/relief/assignments')).data.assignments || [],
    refetchInterval: 30000,
  });
  const board = useQuery({
    queryKey: ['board', '', ''],
    queryFn: async () => (await api.get('/relief/blanket-run')).data,
    refetchInterval: 30000,
  });

  const availability = useMutation({
    mutationFn: async (next) => (await api.patch('/auth/volunteers/availability', { availability: next })).data.volunteer,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['volunteer-profile', user?.userId] });
      qc.invalidateQueries({ queryKey: ['board'] });
      qc.invalidateQueries({ queryKey: ['volunteers'] });
    },
  });

  const volunteer = profile.data;
  const rows = assignments.data || [];
  const active = rows.filter((item) => ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'].includes(item.status));
  const delivered = rows.filter((item) => item.status === 'DELIVERED').length;
  const openTasks = board.data?.openNeeds || [];
  const canClaim = Boolean(board.data?.viewer?.canClaim);

  const header = (
    <PageHeader
      eyebrow="Volunteer Hub"
      title={`Welcome${user?.name ? `, ${String(user.name).split(' ')[0]}` : ''}`}
      subtitle="Your field dashboard for availability, active deliveries, and open relief bundles that need a volunteer."
      actions={(
        <>
          <Link to="/volunteer/tasks" className="btn-primary">Find tasks <ArrowRight size={15} /></Link>
          <Link to="/volunteer/assignments" className="btn-secondary">My assignments</Link>
        </>
      )}
    />
  );

  if (profile.isLoading) {
    return (
      <div className="space-y-6">
        {header}
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (!volunteer) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState
          icon={UserCircle}
          title="Create your volunteer profile"
          description="Add your region, location, delivery skills, vehicle, and availability. The backend uses this profile to verify eligibility before you can claim an open bundle."
          action={<Link to="/volunteer/profile" className="btn-primary">Complete volunteer profile</Link>}
        />
      </div>
    );
  }

  const nextAssignment = active[0];
  const nextStatus = nextAssignment ? ({ ASSIGNED: 'PICKED_UP', PICKED_UP: 'IN_TRANSIT', IN_TRANSIT: 'DELIVERED' }[nextAssignment.status]) : null;
  const markers = active.flatMap((item) => [
    ...(item.pickup?.latitude != null && item.pickup?.longitude != null ? [{ id: `${item.assignmentId}-p`, kind: 'pickup', latitude: item.pickup.latitude, longitude: item.pickup.longitude, title: 'Pickup', subtitle: item.pickup.name || 'Pickup point' }] : []),
    ...(item.dropoff?.latitude != null && item.dropoff?.longitude != null ? [{ id: `${item.assignmentId}-d`, kind: 'dropoff', latitude: item.dropoff.latitude, longitude: item.dropoff.longitude, title: 'Dropoff', subtitle: item.dropoff.name || 'Dropoff area' }] : []),
  ]);
  const routes = active
    .filter((item) => item.pickup?.latitude != null && item.pickup?.longitude != null && item.dropoff?.latitude != null && item.dropoff?.longitude != null)
    .map((item) => ({
      id: item.assignmentId,
      label: `${titleCase(item.category)} delivery`,
      positions: [[item.pickup.latitude, item.pickup.longitude], [item.dropoff.latitude, item.dropoff.longitude]],
    }));

  return (
    <div className="space-y-6">
      {header}

      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-panel sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${volunteer.availability === 'AVAILABLE' ? 'bg-emerald-50 text-verified' : 'bg-slate-100 text-slate-500'}`}>
            <HeartHandshake size={20} />
          </span>
          <div>
            <p className="text-sm font-bold text-navy">{volunteer.name}</p>
            <p className="text-xs text-slate-500">{volunteer.region} · {volunteer.vehicle || 'No vehicle listed'} · {(volunteer.skills || []).map(titleCase).join(', ') || 'No skills listed'}</p>
            {volunteer.reservedForRequestId && <p className="mt-1 text-[11px] font-medium text-amber-700">Reserved for active bundle {String(volunteer.reservedForRequestId).slice(0, 14)}…</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Availability</span>
          {['AVAILABLE', 'BUSY', 'OFFLINE'].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => availability.mutate(value)}
              disabled={availability.isPending}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                volunteer.availability === value
                  ? value === 'AVAILABLE' ? 'bg-verified text-white' : value === 'BUSY' ? 'bg-amber-500 text-white' : 'bg-slate-600 text-white'
                  : 'bg-slate-50 text-slate-500 hover:bg-slate-100'
              }`}
            >
              {statusLabel(value)}
            </button>
          ))}
        </div>
      </div>
      {availability.error && <p className="text-sm text-rose-600">{availability.error.message}</p>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active assignments" value={active.length} icon={Truck} tone="info" hint="Tasks you need to progress." loading={assignments.isLoading} />
        <StatCard label="Delivered" value={delivered} icon={CheckCircle2} tone="success" hint="Completed deliveries on record." loading={assignments.isLoading} />
        <StatCard label="Open bundles" value={openTasks.length} icon={Package} tone="accent" hint="Available to claim across the network." loading={board.isLoading} />
        <StatCard label="Eligible to claim" value={canClaim ? 'Yes' : 'No'} icon={ClipboardList} tone={canClaim ? 'success' : 'slate'} hint={canClaim ? 'Profile available and unreserved.' : 'Set availability or finish an active delivery.'} loading={board.isLoading} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
        <section className="space-y-4">
          <div className="card">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-navy">Next delivery</h2>
                <p className="text-xs text-slate-500">Advance field status here or from My Assignments.</p>
              </div>
              <Link to="/volunteer/assignments" className="btn-ghost btn-xs font-bold">All assignments <ArrowRight size={13} /></Link>
            </div>
            {assignments.isLoading && <div className="mt-4 h-28 animate-pulse rounded-xl bg-slate-50" />}
            {!assignments.isLoading && !nextAssignment && (
              <p className="mt-4 rounded-xl border border-dashed border-slate-200 p-5 text-center text-sm text-slate-400">No active delivery. Claim an open task or wait for an NGO to assign one.</p>
            )}
            {nextAssignment && (
              <div className="mt-4 rounded-2xl border border-slate-200 bg-canvas/50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-extrabold text-navy">{titleCase(nextAssignment.category)} · {nextAssignment.quantity} units</p>
                    <p className="mt-1 text-xs text-slate-500">{nextAssignment.pickup?.name || 'Pickup'} → {nextAssignment.dropoff?.name || 'Dropoff'} · {nextAssignment.distanceKm != null ? `${nextAssignment.distanceKm} km` : 'distance n/a'}</p>
                    <p className="mt-1 text-[11px] text-slate-400">Assigned {timeAgo(nextAssignment.createdAt)} · {nextAssignment.assignmentId}</p>
                  </div>
                  <StatusBadge tone={statusTone(nextAssignment.status)} dot>{statusLabel(nextAssignment.status)}</StatusBadge>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {nextStatus && (
                    <Link to="/volunteer/assignments" className="btn-primary btn-xs">
                      {nextStatus === 'PICKED_UP' ? 'Open to mark picked up' : nextStatus === 'IN_TRANSIT' ? 'Open to mark in transit' : 'Open to mark delivered'} <ArrowRight size={13} />
                    </Link>
                  )}
                  <Link to="/volunteer/map" className="btn-secondary btn-xs">Delivery map</Link>
                </div>
              </div>
            )}
          </div>

          <div className="card">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-navy">Open bundles for you</h2>
                <p className="text-xs text-slate-500">Pre-approved requests waiting for a volunteer to claim.</p>
              </div>
              <Link to="/volunteer/tasks" className="btn-ghost btn-xs font-bold">View all <ArrowRight size={13} /></Link>
            </div>
            {board.isLoading && <div className="mt-4 h-24 animate-pulse rounded-xl bg-slate-50" />}
            {!board.isLoading && openTasks.length === 0 && <p className="mt-4 rounded-xl border border-dashed border-slate-200 p-5 text-center text-sm text-slate-400">No open bundles right now. Check back after the next NGO review.</p>}
            {!board.isLoading && openTasks.length > 0 && (
              <div className="mt-4 space-y-2.5">
                {openTasks.slice(0, 4).map((need) => (
                  <Link key={need.requestId} to="/volunteer/tasks" className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-white px-3.5 py-3 transition hover:border-orange-200">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-navy">{titleCase(need.assistanceType)} · {need.quantity} units</p>
                      <p className="truncate text-xs text-slate-500">{need.region} · {need.ngo?.name || 'NGO'} · {need.ageMinutes != null ? `${need.ageMinutes}m open` : ''}</p>
                    </div>
                    <StatusBadge tone={urgencyTone(need.urgency)}>{titleCase(need.urgency)}</StatusBadge>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="space-y-4">
          <LiveReliefMap
            markers={markers}
            routes={routes}
            height="320px"
            emptyMessage="Active assignment pickup and dropoff points will appear here."
          />
          <div className="card">
            <h2 className="text-base font-extrabold text-navy">Volunteer checklist</h2>
            <div className="mt-3 space-y-2.5 text-sm text-slate-600">
              <p className="flex items-start gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" /> Keep availability accurate — reserved volunteers cannot claim another bundle.</p>
              <p className="flex items-start gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" /> Mark Pickup, In transit, and Delivered so citizens and coordinators see live progress.</p>
              <p className="flex items-start gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" /> Upload proof at delivery. Marking delivered fulfills reserved stock on the backend.</p>
            </div>
            <Link to="/volunteer/profile" className="btn-secondary mt-4 w-full"><Map size={14} /> Edit profile & location</Link>
          </div>
        </section>
      </div>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2, CheckCircle2, Clock3, FileText, Mail, MapPin, Phone, Search, ShieldCheck, XCircle,
} from 'lucide-react';
import { api } from '../../config/api';
import { formatTime, statusLabel, statusTone, timeAgo, titleCase } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatCard from '../../components/portal/StatCard';
import StatusBadge from '../../components/portal/StatusBadge';
import EmptyState from '../../components/portal/EmptyState';
import Drawer from '../../components/portal/Drawer';

const STATES = ['PENDING', 'VERIFIED', 'REJECTED'];

export default function NgoVerification() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('PENDING');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const ngos = useQuery({
    queryKey: ['ngos', 'all'],
    queryFn: async () => (await api.get('/auth/ngos')).data.ngos || [],
    refetchInterval: 30000,
  });

  const rows = ngos.data || [];
  const counts = useMemo(() => STATES.reduce((acc, key) => {
    acc[key] = rows.filter((ngo) => (ngo.verificationStatus || 'PENDING') === key).length;
    return acc;
  }, {}), [rows]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((ngo) => {
      if ((ngo.verificationStatus || 'PENDING') !== status) return false;
      if (query && ![ngo.name, ngo.region, ngo.address, ngo.contactEmail, ngo.contactPhone].some((value) => String(value || '').toLowerCase().includes(query))) return false;
      return true;
    }).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }, [rows, status, search]);

  const selected = rows.find((ngo) => ngo.ngoId === selectedId) || null;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['ngos'] });
    qc.invalidateQueries({ queryKey: ['overview'] });
    qc.invalidateQueries({ queryKey: ['intelligence'] });
    qc.invalidateQueries({ queryKey: ['public-shelters'] });
    qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  const verify = useMutation({
    mutationFn: async ({ ngoId, nextStatus, rejectionReason }) => (await api.post(`/admin/ngos/${ngoId}/verify`, { status: nextStatus, reason: rejectionReason || '' })).data.ngo,
    onSuccess: (ngo, variables) => {
      setNotice(`${ngo?.name || 'Organization'} marked ${variables.nextStatus === 'VERIFIED' ? 'verified' : 'rejected'}.`);
      setError('');
      setReason('');
      if (variables.nextStatus === 'VERIFIED') setSelectedId('');
      invalidate();
    },
    onError: (err) => { setError(err.message); setNotice(''); },
  });

  const openDocument = async (ngoId, key) => {
    setError('');
    try {
      const { data } = await api.get(`/admin/ngos/${ngoId}/documents/download-url`, { params: { key } });
      window.open(data.downloadUrl, '_blank', 'noopener,noreferrer');
      setNotice('Document link opened in a new tab. Document views are audit logged.');
    } catch (err) {
      setError(err.message);
    }
  };

  const review = (ngo) => {
    setSelectedId(ngo.ngoId);
    setReason(ngo.rejectionReason || '');
    setNotice('');
    setError('');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="NGO Verification"
        title="Review organizations before they join the network"
        subtitle="Verify registration details and uploaded documents before granting verified status. Only admin-verified organizations are shown on public shelter maps or eligible to receive approved bundles."
        actions={<button type="button" className="btn-secondary" onClick={() => ngos.refetch()} disabled={ngos.isFetching}>{ngos.isFetching ? 'Refreshing…' : 'Refresh'}</button>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Pending review" value={counts.PENDING || 0} icon={Clock3} tone="accent" hint="New organizations awaiting a verification decision." loading={ngos.isLoading} />
        <StatCard label="Verified" value={counts.VERIFIED || 0} icon={ShieldCheck} tone="success" hint="Eligible for public listings and dispatch." loading={ngos.isLoading} />
        <StatCard label="Rejected" value={counts.REJECTED || 0} icon={XCircle} tone="danger" hint="Can reapply after correcting documents and details." loading={ngos.isLoading} />
      </div>

      {notice && <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800"><CheckCircle2 size={17} className="mt-0.5 shrink-0" /> {notice}</div>}
      {error && !selected && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>}
      {ngos.error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load organizations: {ngos.error.message}</div>}

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {STATES.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatus(key)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${status === key ? 'bg-navy text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'}`}
            >
              {statusLabel(key)}
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${status === key ? 'bg-white/15 text-white' : 'bg-white text-slate-500'}`}>{counts[key] || 0}</span>
            </button>
          ))}
        </div>
        <label className="relative w-full sm:max-w-xs">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Search organization, region…" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
      </div>

      {ngos.isLoading && <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />}

      {!ngos.isLoading && filtered.length === 0 && (
        <EmptyState
          icon={Building2}
          title={`No ${statusLabel(status).toLowerCase()} organizations`}
          description={status === 'PENDING' ? 'New NGO registrations will appear here for document review and verification.' : 'Organizations will appear here once they are reviewed and updated.'}
        />
      )}

      {!ngos.isLoading && filtered.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map((ngo) => (
            <article key={ngo.ngoId} className="card flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-base font-extrabold text-navy">{ngo.name}</h2>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500"><MapPin size={12} /> {ngo.region || 'No region'} · registered {timeAgo(ngo.createdAt)}</p>
                </div>
                <StatusBadge tone={statusTone(ngo.verificationStatus || 'PENDING')} dot>{statusLabel(ngo.verificationStatus || 'PENDING')}</StatusBadge>
              </div>
              <p className="text-sm leading-relaxed text-slate-600">{ngo.address || 'No street address provided.'}</p>
              <div className="flex flex-wrap gap-1.5">
                {(ngo.categories || []).map((category) => <StatusBadge key={category} tone="slate">{titleCase(category)}</StatusBadge>)}
                {(!ngo.categories || ngo.categories.length === 0) && <StatusBadge tone="slate">No categories listed</StatusBadge>}
              </div>
              {(ngo.programs || []).length > 0 && (
                <p className="text-xs leading-relaxed text-slate-500"><span className="font-semibold text-slate-600">Programs:</span> {(ngo.programs || []).join(' · ')}</p>
              )}
              <div className="grid gap-1.5 rounded-xl bg-canvas p-3 text-xs text-slate-600 sm:grid-cols-2">
                <p className="flex items-center gap-1.5 truncate"><Mail size={12} className="shrink-0 text-slate-400" /> {ngo.contactEmail || 'No email'}</p>
                <p className="flex items-center gap-1.5 truncate"><Phone size={12} className="shrink-0 text-slate-400" /> {ngo.contactPhone || 'No phone'}</p>
                <p className="flex items-center gap-1.5"><FileText size={12} className="shrink-0 text-slate-400" /> {(ngo.documents || []).length} document(s)</p>
                <p className="flex items-center gap-1.5"><MapPin size={12} className="shrink-0 text-slate-400" /> Coverage ~{ngo.coverageRadiusKm ?? 25} km</p>
              </div>
              {ngo.verificationStatus === 'REJECTED' && ngo.rejectionReason && (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">Rejection note: {ngo.rejectionReason}</p>
              )}
              <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                <span className="font-mono text-[10px] text-slate-400">{ngo.ngoId}</span>
                <button type="button" className="btn-primary btn-xs" onClick={() => review(ngo)}>Review organization</button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Drawer
        open={Boolean(selected)}
        onClose={() => { setSelectedId(''); setReason(''); }}
        eyebrow={selected ? selected.ngoId : ''}
        title={selected?.name || ''}
        width="max-w-2xl"
      >
        {selected && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={statusTone(selected.verificationStatus || 'PENDING')} dot>{statusLabel(selected.verificationStatus || 'PENDING')}</StatusBadge>
              <StatusBadge tone="slate">{selected.region || 'No region'}</StatusBadge>
              <StatusBadge tone="slate">~{selected.coverageRadiusKm ?? 25} km coverage</StatusBadge>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="card-muted"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Address</p><p className="mt-1 text-sm font-medium text-navy">{selected.address || 'Not provided'}</p></div>
              <div className="card-muted"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Coordinates</p><p className="mt-1 text-sm font-medium text-navy">{selected.latitude != null && selected.longitude != null ? `${selected.latitude}, ${selected.longitude}` : 'Not mapped'}</p></div>
              <div className="card-muted"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Email</p><p className="mt-1 break-all text-sm font-medium text-navy">{selected.contactEmail || 'Not provided'}</p></div>
              <div className="card-muted"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Phone</p><p className="mt-1 text-sm font-medium text-navy">{selected.contactPhone || 'Not provided'}</p></div>
            </div>

            <div>
              <p className="label">Support categories</p>
              <div className="flex flex-wrap gap-1.5">
                {(selected.categories || []).map((category) => <StatusBadge key={category} tone="info">{titleCase(category)}</StatusBadge>)}
                {(selected.categories || []).length === 0 && <span className="text-xs text-slate-400">No categories declared.</span>}
              </div>
            </div>

            <div>
              <p className="label">Programs & initiatives</p>
              <div className="flex flex-wrap gap-1.5">
                {(selected.programs || []).map((program) => <StatusBadge key={program} tone="slate">{program}</StatusBadge>)}
                {(selected.programs || []).length === 0 && <span className="text-xs text-slate-400">No programs listed.</span>}
              </div>
            </div>

            <div>
              <p className="label">Verification documents</p>
              {(selected.documents || []).length > 0 ? (
                <div className="space-y-2">
                  {selected.documents.map((doc) => (
                    <button key={doc.key} type="button" onClick={() => openDocument(selected.ngoId, doc.key)} className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition hover:border-accent/50 hover:bg-orange-50/40">
                      <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-navy"><FileText size={15} className="shrink-0 text-accent" /> <span className="truncate">{doc.fileName || doc.key}</span></span>
                      <span className="shrink-0 text-[11px] font-semibold text-accent">Open ↗</span>
                    </button>
                  ))}
                  <p className="text-[11px] text-slate-400">Opening a document generates a short-lived signed URL and records an audit entry.</p>
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-slate-300 bg-canvas/50 p-4 text-xs text-slate-500">No documents were uploaded. Confirm details directly with the organization before verifying.</p>
              )}
            </div>

            {selected.verificationStatus !== 'PENDING' && (
              <div className="rounded-xl border border-slate-200 bg-canvas/60 p-3 text-xs text-slate-600">
                Last decision: <strong className="text-navy">{statusLabel(selected.verificationStatus)}</strong>
                {selected.verifiedAt ? ` on ${formatTime(selected.verifiedAt)}` : ''}.
                {selected.rejectionReason ? ` Reason: ${selected.rejectionReason}` : ''}
              </div>
            )}

            <div className="card-flat space-y-3">
              <h3 className="text-sm font-bold text-navy">Verification decision</h3>
              <label className="block">
                <span className="label">Reason / note (required when rejecting)</span>
                <textarea className="input min-h-[78px]" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. Registration certificate is unreadable; request a clearer copy." />
              </label>
              {error && <p className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">{error}</p>}
              {notice && <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800">{notice}</p>}
              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  className="btn-success"
                  disabled={verify.isPending || selected.verificationStatus === 'VERIFIED'}
                  onClick={() => verify.mutate({ ngoId: selected.ngoId, nextStatus: 'VERIFIED', rejectionReason: '' })}
                >
                  <ShieldCheck size={15} /> {verify.isPending && verify.variables?.nextStatus === 'VERIFIED' ? 'Verifying…' : 'Verify organization'}
                </button>
                <button
                  type="button"
                  className="btn-danger"
                  disabled={verify.isPending || selected.verificationStatus === 'REJECTED' || !reason.trim()}
                  onClick={() => verify.mutate({ ngoId: selected.ngoId, nextStatus: 'REJECTED', rejectionReason: reason.trim() })}
                >
                  <XCircle size={15} /> {verify.isPending && verify.variables?.nextStatus === 'REJECTED' ? 'Rejecting…' : 'Reject organization'}
                </button>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">Verification makes the NGO eligible for admin-approved dispatch and public shelter listings. It does not approve any request. Rejections notify the NGO owner with the recorded note.</p>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}

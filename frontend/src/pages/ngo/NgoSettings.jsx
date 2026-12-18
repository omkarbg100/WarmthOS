import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2, CheckCircle2, FileText, MapPin, ShieldCheck, Upload, UserPlus, Users, X,
} from 'lucide-react';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { useActiveNgo } from '../../hooks/useActiveNgo';
import { CATEGORIES, formatTime, titleCase } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatusBadge from '../../components/portal/StatusBadge';
import EmptyState from '../../components/portal/EmptyState';

const EMPTY_NGO = {
  name: '',
  region: 'Delhi',
  address: '',
  latitude: 28.6139,
  longitude: 77.209,
  coverageRadiusKm: 25,
  categories: ['BLANKETS', 'FOOD'],
  contactEmail: '',
  contactPhone: '',
};

function CategoryPicker({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {CATEGORIES.map((category) => {
        const active = value.includes(category);
        return (
          <button
            key={category}
            type="button"
            onClick={() => onChange(active ? value.filter((item) => item !== category) : [...value, category])}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              active ? 'border-navy bg-navy text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
            }`}
          >
            {titleCase(category)}
          </button>
        );
      })}
    </div>
  );
}

function NgoRegisterForm({ onCreated, onCancel }) {
  const [form, setForm] = useState(EMPTY_NGO);
  const [docFile, setDocFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [uploadWarning, setUploadWarning] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setUploadWarning('');
    if (form.categories.length === 0) {
      setError('Select at least one service category.');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        ...form,
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
        coverageRadiusKm: Number(form.coverageRadiusKm),
        contactEmail: form.contactEmail || undefined,
      };
      const { data } = await api.post('/auth/ngos', payload);
      const registered = data.ngo;
      let warning = '';
      if (docFile) {
        try {
          const upload = await api.post(`/auth/ngos/${registered.ngoId}/documents/upload-url`, {
            fileName: docFile.name,
            contentType: docFile.type || 'application/octet-stream',
          });
          const put = await fetch(upload.data.uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': docFile.type || 'application/octet-stream' },
            body: docFile,
          });
          if (!put.ok) throw new Error(`Document upload failed (${put.status})`);
        } catch (uploadError) {
          warning = uploadError.message;
        }
      }
      setForm(EMPTY_NGO);
      setDocFile(null);
      setUploadWarning(warning);
      await onCreated(registered, warning);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card space-y-5" onSubmit={submit}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-navy">Register organization profile</h2>
          <p className="mt-1 text-sm text-slate-500">New organizations start with pending status. An administrator verifies eligibility before bundles can be opened for claim.</p>
        </div>
        {onCancel && (
          <button type="button" className="btn-ghost p-2" aria-label="Cancel registration" onClick={onCancel}>
            <X size={17} />
          </button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="ngo-name">Organization name</label>
          <input id="ngo-name" className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Sahayata Winter Relief Foundation" required />
        </div>
        <div>
          <label className="label" htmlFor="ngo-region">Primary region</label>
          <input id="ngo-region" className="input" value={form.region} onChange={(event) => setForm({ ...form, region: event.target.value })} required />
        </div>
        <div>
          <label className="label" htmlFor="ngo-radius">Coverage radius (km)</label>
          <input id="ngo-radius" className="input" type="number" min="1" max="500" value={form.coverageRadiusKm} onChange={(event) => setForm({ ...form, coverageRadiusKm: event.target.value })} required />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="ngo-address">Street address / operational base</label>
          <input id="ngo-address" className="input" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} placeholder="Warehouse or office address" />
        </div>
        <div>
          <label className="label" htmlFor="ngo-lat">Latitude</label>
          <input id="ngo-lat" className="input" type="number" step="0.0001" value={form.latitude} onChange={(event) => setForm({ ...form, latitude: event.target.value })} required />
        </div>
        <div>
          <label className="label" htmlFor="ngo-lng">Longitude</label>
          <input id="ngo-lng" className="input" type="number" step="0.0001" value={form.longitude} onChange={(event) => setForm({ ...form, longitude: event.target.value })} required />
        </div>
        <div>
          <label className="label" htmlFor="ngo-email">Contact email</label>
          <input id="ngo-email" className="input" type="email" value={form.contactEmail} onChange={(event) => setForm({ ...form, contactEmail: event.target.value })} placeholder="relief@organization.org" />
        </div>
        <div>
          <label className="label" htmlFor="ngo-phone">Contact phone</label>
          <input id="ngo-phone" className="input" value={form.contactPhone} onChange={(event) => setForm({ ...form, contactPhone: event.target.value })} placeholder="+91 …" />
        </div>
        <div className="sm:col-span-2">
          <span className="label">Service categories</span>
          <CategoryPicker value={form.categories} onChange={(categories) => setForm({ ...form, categories })} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="ngo-doc">Verification document (optional)</label>
          <input id="ngo-doc" className="input file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-slate-600" type="file" accept=".pdf,.png,.jpg,.jpeg,image/*,application/pdf" onChange={(event) => setDocFile(event.target.files?.[0] || null)} />
          <p className="mt-1 text-[11px] text-slate-400">Registration certificate, trust deed, or authorization letter. Stored privately for admin verification.</p>
        </div>
      </div>

      {error && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {uploadWarning && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">Organization registered, but document upload failed: {uploadWarning}. You can retry from Organization Settings.</p>}

      <div className="flex justify-end">
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Registering…' : 'Register NGO profile'}</button>
      </div>
    </form>
  );
}

function ProfileForm({ ngo }) {
  const qc = useQueryClient();
  const { refreshSession } = useAuth();
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setForm({
      name: ngo.name || '',
      region: ngo.region || '',
      address: ngo.address || '',
      latitude: ngo.latitude ?? 28.6139,
      longitude: ngo.longitude ?? 77.209,
      coverageRadiusKm: ngo.coverageRadiusKm ?? 25,
      categories: Array.isArray(ngo.categories) ? ngo.categories : [],
      contactEmail: ngo.contactEmail || '',
      contactPhone: ngo.contactPhone || '',
    });
    setSaved(false);
  }, [ngo.ngoId, ngo.updatedAt]);

  const save = useMutation({
    mutationFn: async () => (await api.patch(`/auth/ngos/${ngo.ngoId}`, {
      ...form,
      latitude: Number(form.latitude),
      longitude: Number(form.longitude),
      coverageRadiusKm: Number(form.coverageRadiusKm),
    })).data.ngo,
    onSuccess: async () => {
      setSaved(true);
      qc.invalidateQueries({ queryKey: ['my-ngos'] });
      qc.invalidateQueries({ queryKey: ['public-shelters'] });
      try { await refreshSession(); } catch { /* profile refresh is non-blocking */ }
    },
  });

  if (!form) return null;

  return (
    <form className="card space-y-4" onSubmit={(event) => { event.preventDefault(); setSaved(false); save.mutate(); }}>
      <div>
        <h2 className="text-base font-extrabold text-navy">Organization profile</h2>
        <p className="mt-1 text-xs text-slate-500">Public shelter listings show verified organizations only, using this name, address, region, and safe contact details.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="edit-ngo-name">Organization name</label>
          <input id="edit-ngo-name" className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
        </div>
        <div>
          <label className="label" htmlFor="edit-ngo-region">Primary region</label>
          <input id="edit-ngo-region" className="input" value={form.region} onChange={(event) => setForm({ ...form, region: event.target.value })} required />
        </div>
        <div>
          <label className="label" htmlFor="edit-ngo-radius">Coverage radius (km)</label>
          <input id="edit-ngo-radius" className="input" type="number" min="1" max="500" value={form.coverageRadiusKm} onChange={(event) => setForm({ ...form, coverageRadiusKm: event.target.value })} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="edit-ngo-address">Address / operational base</label>
          <input id="edit-ngo-address" className="input" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="edit-ngo-lat">Latitude</label>
          <input id="edit-ngo-lat" className="input" type="number" step="0.0001" value={form.latitude} onChange={(event) => setForm({ ...form, latitude: event.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="edit-ngo-lng">Longitude</label>
          <input id="edit-ngo-lng" className="input" type="number" step="0.0001" value={form.longitude} onChange={(event) => setForm({ ...form, longitude: event.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="edit-ngo-email">Contact email</label>
          <input id="edit-ngo-email" className="input" type="email" value={form.contactEmail} onChange={(event) => setForm({ ...form, contactEmail: event.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="edit-ngo-phone">Contact phone</label>
          <input id="edit-ngo-phone" className="input" value={form.contactPhone} onChange={(event) => setForm({ ...form, contactPhone: event.target.value })} />
        </div>
        <div className="sm:col-span-2">
          <span className="label">Service categories</span>
          <CategoryPicker value={form.categories} onChange={(categories) => setForm({ ...form, categories })} />
        </div>
        {(ngo.programs || []).length > 0 && (
          <div className="sm:col-span-2">
            <span className="label">Programs & initiatives</span>
            <div className="flex flex-wrap gap-1.5">
              {(ngo.programs || []).map((program) => <StatusBadge key={program} tone="slate">{program}</StatusBadge>)}
            </div>
          </div>
        )}
      </div>
      {save.error && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{save.error.message}</p>}
      {saved && <p className="flex items-center gap-1.5 text-sm font-medium text-verified"><CheckCircle2 size={15} /> Organization profile saved.</p>}
      <div className="flex justify-end">
        <button type="submit" className="btn-primary" disabled={save.isPending || form.categories.length === 0}>{save.isPending ? 'Saving…' : 'Save profile'}</button>
      </div>
    </form>
  );
}

function DocumentsCard({ ngo }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isOwner = ngo.ownerUserId === user?.userId;

  const upload = async (event) => {
    event.preventDefault();
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const { data } = await api.post(`/auth/ngos/${ngo.ngoId}/documents/upload-url`, {
        fileName: file.name,
        contentType: file.type || 'application/octet-stream',
      });
      const response = await fetch(data.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
      if (!response.ok) throw new Error(`Upload failed (${response.status})`);
      setFile(null);
      qc.invalidateQueries({ queryKey: ['my-ngos'] });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><ShieldCheck size={17} className="text-verified" /> Verification & documents</h2>
          <p className="mt-1 text-xs text-slate-500">Only the organization owner can upload verification documents.</p>
        </div>
        <StatusBadge tone={ngo.verificationStatus === 'VERIFIED' ? 'success' : ngo.verificationStatus === 'REJECTED' ? 'danger' : 'warning'} dot>
          {titleCase(ngo.verificationStatus || 'PENDING')}
        </StatusBadge>
      </div>

      {ngo.verificationStatus === 'REJECTED' && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{ngo.rejectionReason || 'The administrator rejected this organization profile. Update the profile and upload supporting documents before contacting support.'}</p>
      )}
      {ngo.verifiedAt && <p className="text-xs text-slate-500">Verified {formatTime(ngo.verifiedAt)}</p>}

      <div>
        <p className="label">Stored documents</p>
        {(ngo.documents || []).length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-400">No documents uploaded yet.</p>
        ) : (
          <ul className="space-y-2">
            {ngo.documents.map((document) => (
              <li key={document.key} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-canvas/50 px-3 py-2 text-xs">
                <span className="flex min-w-0 items-center gap-2 font-medium text-slate-700"><FileText size={14} className="shrink-0 text-slate-400" /><span className="truncate">{document.fileName || document.key}</span></span>
                <span className="shrink-0 text-slate-400">{formatTime(document.uploadedAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {isOwner ? (
        <form onSubmit={upload} className="space-y-2.5">
          <label className="label" htmlFor="ngo-upload-doc">Upload another document</label>
          <input id="ngo-upload-doc" className="input file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-slate-600" type="file" accept=".pdf,.png,.jpg,.jpeg,image/*,application/pdf" onChange={(event) => setFile(event.target.files?.[0] || null)} />
          {error && <p className="text-xs text-rose-600">{error}</p>}
          <button type="submit" className="btn-secondary" disabled={!file || busy}><Upload size={14} /> {busy ? 'Uploading…' : 'Upload document'}</button>
        </form>
      ) : (
        <p className="rounded-xl bg-canvas p-3 text-xs text-slate-500">Only the organization owner can upload verification documents.</p>
      )}
    </div>
  );
}

function TeamCard({ ngo }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const canManage = user?.role === 'ADMIN' || ngo.ownerUserId === user?.userId;
  const team = useQuery({
    queryKey: ['ngo-team', ngo.ngoId],
    queryFn: async () => (await api.get(`/auth/ngos/${ngo.ngoId}/team`)).data.members || [],
  });
  const add = useMutation({
    mutationFn: async () => (await api.post(`/auth/ngos/${ngo.ngoId}/team`, { email: email.trim() })).data.member,
    onSuccess: () => {
      setEmail('');
      qc.invalidateQueries({ queryKey: ['ngo-team', ngo.ngoId] });
      qc.invalidateQueries({ queryKey: ['my-ngos'] });
    },
  });
  const remove = useMutation({
    mutationFn: async (userId) => (await api.delete(`/auth/ngos/${ngo.ngoId}/team/${userId}`)).data.member,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ngo-team', ngo.ngoId] });
      qc.invalidateQueries({ queryKey: ['my-ngos'] });
    },
  });
  const error = add.error || remove.error;

  return (
    <div className="card space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><Users size={17} /> Team management</h2>
        <p className="mt-1 text-xs text-slate-500">Coordinators linked to this organization can switch to it in the workspace. Only the owner or an admin can add or remove members.</p>
      </div>

      {team.isLoading && <div className="h-20 animate-pulse rounded-xl bg-slate-50" />}
      {team.error && <p className="text-xs text-rose-600">{team.error.message}</p>}
      {!team.isLoading && !team.error && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {(team.data || []).map((member) => (
            <li key={member.userId} className="flex items-center justify-between gap-3 px-3.5 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-navy">{member.name || 'Team member'} {member.isOwner && <StatusBadge tone="accent" className="ml-1">Owner</StatusBadge>}</p>
                <p className="truncate text-xs text-slate-500">{member.email} · {titleCase(member.role)}</p>
              </div>
              {canManage && !member.isOwner && (
                <button type="button" className="btn-ghost btn-xs text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={() => remove.mutate(member.userId)} disabled={remove.isPending}>
                  Remove
                </button>
              )}
            </li>
          ))}
          {!team.isLoading && (team.data || []).length === 0 && <li className="px-3.5 py-4 text-center text-xs text-slate-400">No team members are linked yet.</li>}
        </ul>
      )}

      {canManage ? (
        <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => { event.preventDefault(); add.mutate(); }}>
          <input className="input flex-1" type="email" placeholder="Existing NGO account email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          <button type="submit" className="btn-secondary shrink-0" disabled={!email.trim() || add.isPending}><UserPlus size={15} /> {add.isPending ? 'Adding…' : 'Add coordinator'}</button>
        </form>
      ) : (
        <p className="rounded-xl bg-canvas p-3 text-xs text-slate-500">Only the organization owner or an administrator can manage team membership.</p>
      )}
      {canManage && <p className="text-[11px] text-slate-400">The account must already be registered with the NGO role. Admins can change roles in User Management.</p>}
      {error && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error.message}</p>}
    </div>
  );
}

export default function NgoSettings() {
  const { refreshSession } = useAuth();
  const { ngos, ngo, ngoId, setActiveNgoId, isLoading, error, refetch } = useActiveNgo();
  const [showRegister, setShowRegister] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!isLoading && !error && ngos.length === 0) setShowRegister(true);
  }, [isLoading, error, ngos.length]);

  const onCreated = async (registered, warning) => {
    setNotice(`"${registered.name}" was registered and is pending admin verification.${warning ? ` Document upload warning: ${warning}` : ''}`);
    setShowRegister(false);
    setActiveNgoId(registered.ngoId);
    try { await refreshSession(); } catch { /* session refresh non-blocking */ }
    try { await refetch(); } catch { /* NGO query refetch non-blocking */ }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Organization Settings"
        title="Organization profile & team"
        subtitle="Maintain accurate public shelter details, verification documents, and the coordinators who can operate under this organization."
        actions={(
          <>
            {ngos.length > 0 && <button type="button" className="btn-secondary" onClick={() => setShowRegister((value) => !value)}><Building2 size={15} /> {showRegister ? 'Hide registration' : 'Register another NGO'}</button>}
            <button type="button" className="btn-ghost" onClick={() => refetch()}>Refresh</button>
          </>
        )}
      />

      {notice && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div>}
      {error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load NGO profiles: {error.message}</div>}

      {isLoading && <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />}

      {!isLoading && !error && ngos.length > 0 && (
        <div className="card p-4">
          <span className="label">Active organization</span>
          <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
            {ngos.map((item) => {
              const selected = item.ngoId === ngoId;
              return (
                <button
                  key={item.ngoId}
                  type="button"
                  onClick={() => setActiveNgoId(item.ngoId)}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    selected ? 'border-accent bg-orange-50/60 ring-2 ring-accent/15' : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-navy">{item.name}</p>
                      <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-slate-500"><MapPin size={11} /> {item.region} · {item.ngoId}</p>
                    </div>
                    <StatusBadge tone={item.verificationStatus === 'VERIFIED' ? 'success' : item.verificationStatus === 'REJECTED' ? 'danger' : 'warning'}>{titleCase(item.verificationStatus)}</StatusBadge>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!isLoading && !error && ngos.length === 0 && !showRegister && (
        <EmptyState icon={Building2} title="No organization profile yet" description="Register your NGO to manage inventory, incoming requests, and team members." action={<button type="button" className="btn-primary" onClick={() => setShowRegister(true)}>Register NGO</button>} />
      )}

      {(showRegister || (!isLoading && !error && ngos.length === 0)) && (
        <NgoRegisterForm onCreated={onCreated} onCancel={ngos.length > 0 ? () => setShowRegister(false) : null} />
      )}

      {ngo && (
        <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
          <ProfileForm ngo={ngo} />
          <div className="space-y-6">
            <DocumentsCard ngo={ngo} />
            <TeamCard ngo={ngo} />
          </div>
        </div>
      )}
    </div>
  );
}

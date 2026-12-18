import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { useActiveNgo } from '../../hooks/useActiveNgo';

const STATUS_STYLES = {
  VERIFIED: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  PENDING: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  REJECTED: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
};

const STATUS_LABELS = {
  VERIFIED: 'Verified',
  PENDING: 'Pending verification',
  REJECTED: 'Rejected',
};

export default function NgoDashboard() {
  const { refreshSession } = useAuth();
  const { ngoId, ngo, ngos, setActiveNgoId, isLoading, isFetching, error, refetch } = useActiveNgo();
  const [showRegister, setShowRegister] = useState(false);
  const [notice, setNotice] = useState('');
  const inv = useQuery({ queryKey: ['inv', ngoId], queryFn: async () => (await api.get(`/relief/inventory/${ngoId}`)).data.items, enabled: !!ngoId });
  const recs = useQuery({ queryKey: ['recs', ngoId], queryFn: async () => (await api.get(`/relief/recommendations?ngoId=${encodeURIComponent(ngoId)}`)).data.recommendations, enabled: !!ngoId });
  const hasNgos = ngos.length > 0;
  const showForm = !isLoading && !error && (showRegister || !hasNgos);

  const handleRegistered = async (registered, uploadWarning) => {
    setNotice(`NGO "${registered.name}" registered (${registered.ngoId}) with status PENDING. An admin must verify it before opening requests for claim.${uploadWarning ? ` Document upload failed: ${uploadWarning}` : ''}`);
    setShowRegister(false);
    setActiveNgoId(registered.ngoId);
    try {
      await refreshSession();
    } catch (e) {
      setNotice((current) => `${current} Could not refresh your session: ${e.message}`);
    }
    try {
      await refetch();
    } catch {}
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">NGO dashboard</h1>
          <p className="mt-1 text-sm text-slate-400">Manage your linked NGO profiles, inventory, and AI recommendations.</p>
        </div>
        <button type="button" className="btn-secondary" onClick={() => refetch()} disabled={isFetching}>{isFetching ? 'Refreshing...' : 'Refresh status'}</button>
      </div>

      {notice && <div className="card border-emerald-500/30 text-sm text-emerald-300">{notice}</div>}
      {error && (
        <div className="card border-rose-500/30 text-sm text-rose-300">
          Could not load NGO profiles: {error.message}
          <button type="button" className="ml-3 underline" onClick={() => refetch()}>Try again</button>
        </div>
      )}
      {isLoading && <div className="card text-slate-400">Loading NGO profiles...</div>}

      {hasNgos && (
        <>
          <div className="card space-y-3">
            <div>
              <h2 className="font-semibold">Linked NGO profiles</h2>
              <p className="mt-1 text-sm text-slate-400">{ngos.length === 1 ? 'This NGO is linked to your account.' : 'Select the NGO you want to manage on this page and across inventory and recommendations.'}</p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {ngos.map((item) => {
                const selected = item.ngoId === ngoId;
                const status = item.verificationStatus || 'PENDING';
                return (
                  <button
                    key={item.ngoId}
                    type="button"
                    onClick={() => setActiveNgoId(item.ngoId)}
                    className={`rounded-xl border p-4 text-left transition ${selected ? 'border-amber-400/60 bg-amber-400/5' : 'border-slate-800 bg-slate-900/40 hover:border-slate-700'}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold">{item.name}</div>
                        <div className="mt-1 text-xs text-slate-400">{item.region} · {item.ngoId}</div>
                      </div>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${STATUS_STYLES[status] || STATUS_STYLES.PENDING}`}>{STATUS_LABELS[status] || status}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {ngo && <VerificationStatus ngo={ngo} />}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="card"><div className="text-sm text-slate-400">Inventory items</div><div className="mt-2 text-3xl font-bold">{inv.data?.length ?? 0}</div><div className="mt-1 text-xs text-slate-400">{ngo?.name || '—'}</div></div>
            <div className="card"><div className="text-sm text-slate-400">Pending recommendations</div><div className="mt-2 text-3xl font-bold">{recs.data?.length ?? 0}</div><div className="mt-1 text-xs text-slate-400">Awaiting your decision</div></div>
            <div className="card"><div className="text-sm text-slate-400">Selected NGO</div><div className="mt-2 truncate text-lg font-semibold">{ngo?.name || '—'}</div><div className="mt-1 text-xs text-slate-400">{ngo?.region || '—'} · {ngo?.ngoId || '—'}</div></div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link className="btn-primary" to="/drives">Open Blanket Run board</Link>
            <Link className="btn-secondary" to="/ngo/inventory">Manage inventory</Link>
            <Link className="btn-secondary" to="/ngo/recommendations">Review recommendations</Link>
          </div>

          <div>
            <button type="button" className="btn-secondary" onClick={() => setShowRegister((value) => !value)}>{showRegister ? 'Hide registration form' : 'Register another NGO'}</button>
          </div>
        </>
      )}

      {!isLoading && !error && !hasNgos && (
        <div className="card text-amber-300">No NGO profile is linked to this account yet. Register your NGO below.</div>
      )}

      {showForm && (
        <div className="card">
          <h2 className="font-semibold">Register NGO profile</h2>
          <p className="mt-1 text-sm text-slate-400">New NGO profiles start as pending until an admin verifies them.</p>
          <NgoRegisterForm onRegistered={handleRegistered} />
        </div>
      )}
    </div>
  );
}

function VerificationStatus({ ngo }) {
  const status = ngo.verificationStatus || 'PENDING';
  if (status === 'VERIFIED') {
    return (
      <div className="card border-emerald-500/30 text-sm text-emerald-300">
        <span className="font-semibold">Verified by admin.</span> You can manage inventory and open eligible recommendations for volunteer claim. {ngo.verifiedAt && <span className="text-xs text-emerald-200/70">Verified {new Date(ngo.verifiedAt).toLocaleString()}</span>}
      </div>
    );
  }
  if (status === 'REJECTED') {
    return (
      <div className="card border-rose-500/30 text-sm text-rose-300">
        <span className="font-semibold">Verification rejected.</span> {ngo.rejectionReason || 'Contact an administrator for details.'} You can register another NGO profile if needed.
      </div>
    );
  }
  return (
    <div className="card border-amber-400/30 text-sm text-amber-200">
      <span className="font-semibold">Verification pending.</span> An admin must verify this NGO before you can open recommendations for claim. You can prepare inventory now.
    </div>
  );
}

function NgoRegisterForm({ onRegistered }) {
  const [form, setForm] = useState({ name: '', region: 'Delhi', latitude: 28.6139, longitude: 77.209, coverageRadiusKm: 25, categories: 'BLANKETS,FOOD' });
  const [err, setErr] = useState('');
  const [docFile, setDocFile] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    try {
      const payload = { ...form, latitude: Number(form.latitude), longitude: Number(form.longitude), coverageRadiusKm: Number(form.coverageRadiusKm), categories: form.categories.split(',').map((s) => s.trim()).filter(Boolean) };
      const { data } = await api.post('/auth/ngos', payload);
      const registered = data.ngo;
      let uploadWarning = '';
      if (docFile) {
        try {
          const up = await api.post(`/auth/ngos/${registered.ngoId}/documents/upload-url`, { fileName: docFile.name, contentType: docFile.type || 'application/octet-stream' });
          await fetch(up.data.uploadUrl, { method: 'PUT', headers: { 'Content-Type': docFile.type || 'application/octet-stream' }, body: docFile });
        } catch (uploadError) {
          uploadWarning = uploadError.message;
        }
      }
      await onRegistered(registered, uploadWarning);
    } catch (e) { setErr(e.message); }
  };
  return (
    <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={submit}>
      <input className="input" placeholder="NGO name" value={form.name} onChange={set('name')} required />
      <input className="input" placeholder="Region" value={form.region} onChange={set('region')} required />
      <input className="input" placeholder="Latitude" value={form.latitude} onChange={set('latitude')} />
      <input className="input" placeholder="Longitude" value={form.longitude} onChange={set('longitude')} />
      <input className="input" placeholder="Coverage radius (km)" value={form.coverageRadiusKm} onChange={set('coverageRadiusKm')} />
      <input className="input" placeholder="Categories (comma separated)" value={form.categories} onChange={set('categories')} />
      <div className="sm:col-span-2"><label className="label">Verification documents</label><input className="input" type="file" accept=".pdf,.png,.jpg,.jpeg,image/*,application/pdf" onChange={(e) => setDocFile(e.target.files?.[0] || null)} /></div>
      {err && <p className="text-sm text-rose-400 sm:col-span-2">{err}</p>}
      <button className="btn-primary sm:col-span-2">Register NGO</button>
    </form>
  );
}

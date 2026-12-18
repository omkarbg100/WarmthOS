import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight, BedDouble, CircleAlert, Clock3, LocateFixed, Package, Pill, Shirt, Soup, Sparkles, UserCheck,
} from 'lucide-react';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { CATEGORIES, REGIONS, titleCase } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';

const CATEGORY_META = {
  BLANKETS: { icon: Package, hint: 'Blankets, quilts, mats' },
  CLOTHES: { icon: Shirt, hint: 'Winter wear & footwear' },
  FOOD: { icon: Soup, hint: 'Cooked meals or dry ration' },
  MEDICINES: { icon: Pill, hint: 'Essential medicines' },
  SHELTER: { icon: BedDouble, hint: 'Temporary safe shelter' },
};

const URGENCIES = [
  { value: 'LOW', label: 'Low', hint: 'Can wait a few days' },
  { value: 'MEDIUM', label: 'Medium', hint: 'Needed soon' },
  { value: 'HIGH', label: 'High', hint: 'Urgent need today' },
  { value: 'CRITICAL', label: 'Critical', hint: 'Immediate danger to life' },
];

const URGENCY_STYLE = {
  LOW: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  MEDIUM: 'border-sky-200 bg-sky-50 text-sky-700',
  HIGH: 'border-amber-300 bg-amber-50 text-amber-800',
  CRITICAL: 'border-rose-300 bg-rose-50 text-rose-700',
};

export default function NewRequest() {
  const { user } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [form, setForm] = useState({
    citizenName: user?.name || '',
    contactPhone: user?.phone || '',
    region: user?.region || 'Delhi',
    assistanceType: 'BLANKETS',
    quantity: 1,
    urgency: 'MEDIUM',
    description: '',
    useLocation: false,
    latitude: '',
    longitude: '',
  });
  const [errors, setErrors] = useState({});
  const [geoError, setGeoError] = useState('');

  const create = useMutation({
    mutationFn: async () => {
      const payload = {
        region: form.region.trim(),
        assistanceType: form.assistanceType,
        quantity: Number(form.quantity),
        urgency: form.urgency,
        description: form.description.trim(),
        ...(form.citizenName.trim() ? { citizenName: form.citizenName.trim() } : {}),
        ...(form.contactPhone.trim() ? { contactPhone: form.contactPhone.trim() } : {}),
        ...(form.useLocation && form.latitude !== '' && form.longitude !== '' ? {
          latitude: Number(form.latitude),
          longitude: Number(form.longitude),
        } : {}),
      };
      return (await api.post('/relief/requests', payload)).data.request;
    },
    onSuccess: (request) => {
      qc.invalidateQueries({ queryKey: ['my-requests'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      nav(`/citizen/requests/${request.requestId}`);
    },
  });

  const set = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const locate = () => {
    setGeoError('');
    if (!navigator.geolocation) { setGeoError('Geolocation is not supported in this browser.'); return; }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setForm((current) => ({
          ...current,
          useLocation: true,
          latitude: Number(position.coords.latitude.toFixed(4)),
          longitude: Number(position.coords.longitude.toFixed(4)),
        }));
      },
      () => setGeoError('Could not get your location. You can still submit with just your region, or enter coordinates manually.'),
      { enableHighAccuracy: false, timeout: 8000 },
    );
  };

  const submit = (event) => {
    event.preventDefault();
    const next = {};
    if (!form.region.trim()) next.region = 'Region is required';
    if (!Number.isInteger(Number(form.quantity)) || Number(form.quantity) < 1 || Number(form.quantity) > 1000) next.quantity = 'Enter a whole number between 1 and 1000';
    const length = form.description.trim().length;
    if (length < 1) next.description = 'Please briefly describe what is needed';
    if (length > 2000) next.description = 'Description must be 2000 characters or fewer';
    if (form.useLocation && (form.latitude === '' || form.longitude === '')) next.location = 'Enter both latitude and longitude or turn off exact location';
    setErrors(next);
    if (Object.keys(next).length === 0) create.mutate();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Request Assistance"
        title="Tell us what you need"
        subtitle="Share a few details so relief coordinators can understand your situation. You can track progress from submission to delivery."
        actions={<span className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-800"><Sparkles size={13} /> AI advises · humans approve</span>}
      />

      <form onSubmit={submit} className="grid gap-6 xl:grid-cols-[1.45fr_1fr]">
        <div className="space-y-6">
          <section className="card space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-navy">1. What kind of help is needed?</h2>
              <p className="mt-0.5 text-xs text-slate-500">Choose the primary relief item. You can submit another request if you need something else.</p>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {CATEGORIES.map((category) => {
                const { icon: Icon, hint } = CATEGORY_META[category];
                const active = form.assistanceType === category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => set('assistanceType', category)}
                    aria-pressed={active}
                    className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition ${active ? 'border-accent bg-orange-50/70 ring-2 ring-accent/15' : 'border-slate-200 bg-white hover:border-slate-300'}`}
                  >
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${active ? 'bg-accent text-navy' : 'bg-canvas text-slate-500'}`}><Icon size={17} /></span>
                    <span>
                      <span className="block text-sm font-bold text-navy">{titleCase(category)}</span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="card space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-navy">2. Quantity & urgency</h2>
              <p className="mt-0.5 text-xs text-slate-500">Approximate the number of people or units needed. Urgency helps prioritize review; it does not replace emergency services.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-[150px_1fr]">
              <div>
                <label className="label" htmlFor="req-quantity">Quantity / units</label>
                <input id="req-quantity" className="input" type="number" min="1" max="1000" step="1" value={form.quantity} onChange={(event) => set('quantity', event.target.value)} />
                {errors.quantity && <p className="mt-1 text-xs text-rose-600">{errors.quantity}</p>}
              </div>
              <div>
                <span className="label">Urgency</span>
                <div className="flex flex-wrap gap-2">
                  {URGENCIES.map((item) => {
                    const active = form.urgency === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => set('urgency', item.value)}
                        title={item.hint}
                        className={`rounded-xl border px-3.5 py-2 text-left text-xs font-bold transition ${active ? URGENCY_STYLE[item.value] : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'}`}
                      >
                        <span className="block">{item.label}</span>
                        <span className="mt-0.5 block text-[10px] font-medium opacity-80">{item.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            {form.urgency === 'CRITICAL' && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs leading-relaxed text-rose-800">
                <CircleAlert size={15} className="mt-0.5 shrink-0" />
                <p>For immediate danger to life or medical emergencies, contact local emergency services (112 in India) right away. WarmthOS coordinates relief supplies and is not an emergency dispatch line.</p>
              </div>
            )}
          </section>

          <section className="card space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-navy">3. Location & description</h2>
              <p className="mt-0.5 text-xs text-slate-500">Your region helps match nearby NGOs. Exact coordinates are optional and only shared with authorized coordinators.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="req-region">Region / city</label>
                <input id="req-region" className="input" list="request-region-options" value={form.region} onChange={(event) => set('region', event.target.value)} placeholder="Start typing your city" />
                <datalist id="request-region-options">{REGIONS.map((item) => <option key={item} value={item} />)}</datalist>
                {errors.region && <p className="mt-1 text-xs text-rose-600">{errors.region}</p>}
              </div>
              <div className="flex items-end">
                <button type="button" className="btn-secondary w-full" onClick={locate}><LocateFixed size={15} /> Use my current location (optional)</button>
              </div>
            </div>
            {geoError && <p className="text-xs text-amber-700">{geoError}</p>}
            {form.useLocation && (
              <div className="rounded-xl border border-slate-200 bg-canvas/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-navy">Exact coordinates attached</p>
                  <button type="button" className="text-[11px] font-semibold text-slate-500 underline" onClick={() => setForm((current) => ({ ...current, useLocation: false, latitude: '', longitude: '' }))}>Remove</button>
                </div>
                <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                  <div><label className="label" htmlFor="req-lat">Latitude</label><input id="req-lat" className="input" type="number" step="0.0001" value={form.latitude} onChange={(event) => set('latitude', event.target.value)} /></div>
                  <div><label className="label" htmlFor="req-lng">Longitude</label><input id="req-lng" className="input" type="number" step="0.0001" value={form.longitude} onChange={(event) => set('longitude', event.target.value)} /></div>
                </div>
                {errors.location && <p className="mt-1 text-xs text-rose-600">{errors.location}</p>}
              </div>
            )}
            <div>
              <label className="label" htmlFor="req-description">Describe the situation</label>
              <textarea id="req-description" className="input min-h-[120px] resize-y" maxLength="2000" placeholder="e.g. Two elderly people in our household need blankets; we are near the bus depot and can receive during the day." value={form.description} onChange={(event) => set('description', event.target.value)} />
              <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                <span>{errors.description ? <span className="text-rose-600">{errors.description}</span> : 'Include household size, accessibility needs, or best time to visit.'}</span>
                <span>{form.description.length}/2000</span>
              </div>
            </div>
          </section>

          <section className="card space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-navy">4. Contact details</h2>
              <p className="mt-0.5 text-xs text-slate-500">Used by authorized NGO/admin responders to coordinate delivery. Never shown on public maps.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="req-name">Your name</label>
                <input id="req-name" className="input" value={form.citizenName} onChange={(event) => set('citizenName', event.target.value)} placeholder="Name for the responder" />
              </div>
              <div>
                <label className="label" htmlFor="req-phone">Contact phone</label>
                <input id="req-phone" className="input" value={form.contactPhone} onChange={(event) => set('contactPhone', event.target.value)} placeholder="Phone number for coordination" />
              </div>
            </div>
          </section>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-24 xl:self-start">
          <div className="card space-y-4">
            <h2 className="text-base font-extrabold text-navy">Request summary</h2>
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Assistance</dt><dd className="font-semibold text-navy">{titleCase(form.assistanceType)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Quantity</dt><dd className="font-semibold text-navy">{form.quantity || '—'} units</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Urgency</dt><dd className="font-semibold text-navy">{titleCase(form.urgency)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Region</dt><dd className="max-w-[60%] truncate text-right font-semibold text-navy">{form.region || '—'}</dd></div>
            </dl>
            {create.error && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{create.error.message}</p>}
            <button type="submit" className="btn-primary w-full" disabled={create.isPending}>
              {create.isPending ? 'Submitting request…' : 'Submit relief request'} {!create.isPending && <ArrowRight size={15} />}
            </button>
            <p className="text-[11px] leading-relaxed text-slate-400">By submitting, you confirm the information is accurate. You can view every status update in My Requests.</p>
          </div>

          <div className="card">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><UserCheck size={17} className="text-verified" /> What happens next</h2>
            <ol className="mt-3 space-y-3 text-xs leading-relaxed text-slate-600">
              <li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-navy text-[10px] font-bold text-white">1</span><span><strong className="text-navy">Submitted.</strong> Your request enters the queue immediately.</span></li>
              <li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-navy text-[10px] font-bold text-white">2</span><span><strong className="text-navy">AI analysis.</strong> Priority scoring and NGO matching run via a deterministic model; output is advisory only.</span></li>
              <li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-navy text-[10px] font-bold text-white">3</span><span><strong className="text-navy">Human review.</strong> An NGO coordinator or admin checks stock and volunteer availability before approving.</span></li>
              <li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-navy text-[10px] font-bold text-white">4</span><span><strong className="text-navy">Dispatch & delivery.</strong> A volunteer is assigned or claims the bundle; track status to delivered.</span></li>
            </ol>
          </div>

          <div className="card">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><Clock3 size={17} className="text-accent" /> Need shelter right now?</h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">Browse admin-verified shelters and relief points near you. No account information is exposed on the shelter map.</p>
            <Link to="/citizen/shelters" className="btn-secondary mt-3 w-full">View nearby shelters</Link>
          </div>
        </aside>
      </form>
    </div>
  );
}

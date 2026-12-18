import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CheckCircle2, LocateFixed, MapPin, Save, UserCircle } from 'lucide-react';
import { api } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { REGIONS, statusLabel, titleCase } from '../../utils/format';
import PageHeader from '../../components/portal/PageHeader';
import StatusBadge from '../../components/portal/StatusBadge';

const SKILL_SUGGESTIONS = ['Driving', 'First aid', 'Sorting', 'Loading', 'Counselling', 'Cooking', 'Data entry'];
const EMPTY = { name: '', region: 'Delhi', latitude: 28.6139, longitude: 77.209, skills: [], vehicle: '', availability: 'AVAILABLE' };

export default function VolunteerProfile() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [customSkill, setCustomSkill] = useState('');
  const [geoError, setGeoError] = useState('');
  const [saved, setSaved] = useState(false);

  const profile = useQuery({
    queryKey: ['volunteer-profile', user?.userId],
    queryFn: async () => (await api.get('/auth/volunteers/me')).data.volunteer || null,
  });

  useEffect(() => {
    const data = profile.data;
    if (data) {
      setForm({
        name: data.name || user?.name || '',
        region: data.region || user?.region || 'Delhi',
        latitude: data.latitude ?? 28.6139,
        longitude: data.longitude ?? 77.209,
        skills: Array.isArray(data.skills) ? data.skills : [],
        vehicle: data.vehicle || '',
        availability: data.availability || 'AVAILABLE',
      });
    } else if (!profile.isLoading && !form.name) {
      setForm((current) => ({ ...current, name: user?.name || '', region: user?.region || 'Delhi' }));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.data, profile.isLoading, user?.name, user?.region]);

  const save = useMutation({
    mutationFn: async () => (await api.post('/auth/volunteers/profile', {
      ...form,
      latitude: Number(form.latitude),
      longitude: Number(form.longitude),
      skills: form.skills,
    })).data.volunteer,
    onSuccess: () => {
      setSaved(true);
      qc.invalidateQueries({ queryKey: ['volunteer-profile', user?.userId] });
      qc.invalidateQueries({ queryKey: ['board'] });
      qc.invalidateQueries({ queryKey: ['volunteers'] });
    },
  });

  const toggleSkill = (skill) => setForm((current) => ({
    ...current,
    skills: current.skills.includes(skill) ? current.skills.filter((item) => item !== skill) : [...current.skills, skill],
  }));

  const addCustomSkill = () => {
    const value = customSkill.trim();
    if (!value || form.skills.some((skill) => skill.toLowerCase() === value.toLowerCase())) return;
    setForm((current) => ({ ...current, skills: [...current.skills, titleCase(value)] }));
    setCustomSkill('');
  };

  const useMyLocation = () => {
    setGeoError('');
    if (!navigator.geolocation) { setGeoError('Geolocation is not supported by this browser.'); return; }
    navigator.geolocation.getCurrentPosition(
      (position) => setForm((current) => ({ ...current, latitude: Number(position.coords.latitude.toFixed(4)), longitude: Number(position.coords.longitude.toFixed(4)) })),
      () => setGeoError('Could not read your location. Enter coordinates manually.'),
      { enableHighAccuracy: false, timeout: 8000 },
    );
  };

  const volunteer = profile.data;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Volunteer Profile"
        title="Delivery profile & availability"
        subtitle="Your profile powers eligibility checks for claiming bundles and assignment matching. Keep location, vehicle, and availability current."
        actions={(
          <>
            <Link to="/volunteer" className="btn-secondary">Dashboard</Link>
            {volunteer && <StatusBadge tone={volunteer.availability === 'AVAILABLE' ? 'success' : volunteer.availability === 'BUSY' ? 'warning' : 'slate'} dot>{statusLabel(volunteer.availability)}</StatusBadge>}
          </>
        )}
      />

      {profile.isLoading && <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
      {profile.error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Could not load volunteer profile: {profile.error.message}</div>}

      {!profile.isLoading && !profile.error && (
        <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
          <form className="card space-y-5" onSubmit={(event) => { event.preventDefault(); setSaved(false); save.mutate(); }}>
            {!volunteer && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-800">
                <UserCircle size={17} className="mt-0.5 shrink-0" />
                <p>No volunteer profile exists yet. Complete and save the form below to become eligible for open bundles.</p>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="label" htmlFor="vol-name">Full name</label>
                <input id="vol-name" className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
              </div>
              <div>
                <label className="label" htmlFor="vol-region">Operating region</label>
                <input id="vol-region" className="input" list="vol-region-options" value={form.region} onChange={(event) => setForm({ ...form, region: event.target.value })} required />
                <datalist id="vol-region-options">{REGIONS.map((item) => <option key={item} value={item} />)}</datalist>
              </div>
              <div>
                <label className="label" htmlFor="vol-availability">Availability</label>
                <select id="vol-availability" className="input" value={form.availability} onChange={(event) => setForm({ ...form, availability: event.target.value })}>
                  <option value="AVAILABLE">Available — can be assigned & claim bundles</option>
                  <option value="BUSY">Busy — visible but not assignable</option>
                  <option value="OFFLINE">Offline — not assigned</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="vol-lat">Latitude</label>
                <input id="vol-lat" className="input" type="number" step="0.0001" min="-90" max="90" value={form.latitude} onChange={(event) => setForm({ ...form, latitude: event.target.value })} required />
              </div>
              <div>
                <label className="label" htmlFor="vol-lng">Longitude</label>
                <input id="vol-lng" className="input" type="number" step="0.0001" min="-180" max="180" value={form.longitude} onChange={(event) => setForm({ ...form, longitude: event.target.value })} required />
              </div>
              <div className="sm:col-span-2">
                <button type="button" className="btn-secondary btn-xs" onClick={useMyLocation}><LocateFixed size={14} /> Use my current location</button>
                {geoError && <p className="mt-1.5 text-xs text-rose-600">{geoError}</p>}
              </div>
              <div className="sm:col-span-2">
                <label className="label" htmlFor="vol-vehicle">Vehicle / transport</label>
                <input id="vol-vehicle" className="input" value={form.vehicle} onChange={(event) => setForm({ ...form, vehicle: event.target.value })} placeholder="e.g. Bicycle, motorbike, car, on foot" />
              </div>
              <div className="sm:col-span-2">
                <span className="label">Skills</span>
                <div className="flex flex-wrap gap-2">
                  {SKILL_SUGGESTIONS.map((skill) => {
                    const active = form.skills.some((item) => item.toLowerCase() === skill.toLowerCase());
                    return (
                      <button key={skill} type="button" onClick={() => toggleSkill(skill)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${active ? 'border-navy bg-navy text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}>
                        {skill}
                      </button>
                    );
                  })}
                </div>
                {form.skills.filter((skill) => !SKILL_SUGGESTIONS.some((item) => item.toLowerCase() === skill.toLowerCase())).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {form.skills.filter((skill) => !SKILL_SUGGESTIONS.some((item) => item.toLowerCase() === skill.toLowerCase())).map((skill) => (
                      <button key={skill} type="button" onClick={() => toggleSkill(skill)} className="rounded-full bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-700">× {skill}</button>
                    ))}
                  </div>
                )}
                <div className="mt-2.5 flex gap-2">
                  <input className="input" placeholder="Add another skill" value={customSkill} onChange={(event) => setCustomSkill(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addCustomSkill(); } }} />
                  <button type="button" className="btn-secondary shrink-0" onClick={addCustomSkill} disabled={!customSkill.trim()}>Add</button>
                </div>
              </div>
            </div>

            {save.error && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{save.error.message}</p>}
            {saved && <p className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-800"><CheckCircle2 size={16} /> Volunteer profile saved. Eligibility is up to date.</p>}
            <div className="flex justify-end">
              <button type="submit" className="btn-primary" disabled={save.isPending}><Save size={15} /> {save.isPending ? 'Saving…' : volunteer ? 'Save profile' : 'Create volunteer profile'}</button>
            </div>
          </form>

          <aside className="space-y-4">
            <div className="card">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-navy"><MapPin size={17} className="text-accent" /> How your profile is used</h2>
              <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-slate-600">
                <li className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" /> Backend validates that your profile exists, you are Available, and you have no active reservation before allowing a claim.</li>
                <li className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" /> Auto-assignment and NGO manual assignment prefer available volunteers in the request region.</li>
                <li className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" /> Your coordinates help calculate distance to pickup and dropoff.</li>
              </ul>
            </div>
            {volunteer?.reservedForRequestId && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p className="font-bold">Reservation active</p>
                <p className="mt-1 text-xs leading-relaxed">You are reserved for an active assignment. Complete or cancel it before claiming another bundle. Switching to Busy or Offline does not release an active reservation.</p>
                <Link to="/volunteer/assignments" className="btn-secondary mt-3 w-full">Open my assignments</Link>
              </div>
            )}
            <div className="card">
              <h2 className="text-base font-extrabold text-navy">Open tasks preview</h2>
              <p className="mt-1 text-xs text-slate-500">Availability changes apply immediately. If you set Available and are not reserved, open bundles become claimable.</p>
              <Link to="/volunteer/tasks" className="btn-primary mt-3 w-full">Browse available tasks</Link>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

const TONES = {
  accent: 'bg-orange-50 text-orange-600',
  success: 'bg-emerald-50 text-emerald-600',
  info: 'bg-sky-50 text-sky-600',
  danger: 'bg-rose-50 text-rose-600',
  slate: 'bg-slate-100 text-slate-600',
  indigo: 'bg-indigo-50 text-indigo-600',
};

export default function StatCard({ label, value, hint, icon: Icon, tone = 'slate', loading = false }) {
  return (
    <div className="card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
          {loading ? (
            <div className="mt-3 h-8 w-20 animate-pulse rounded-lg bg-slate-100" />
          ) : (
            <p className="mt-2 text-3xl font-extrabold tracking-tight text-navy">{value ?? 0}</p>
          )}
        </div>
        {Icon && (
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONES[tone] || TONES.slate}`}>
            <Icon size={19} />
          </div>
        )}
      </div>
      {hint && <p className="mt-3 text-xs leading-relaxed text-slate-500">{hint}</p>}
    </div>
  );
}

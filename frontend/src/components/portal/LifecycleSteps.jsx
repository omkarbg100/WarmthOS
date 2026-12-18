const FLOW = ['SUBMITTED', 'AI_ANALYZED', 'PENDING_APPROVAL', 'ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED'];
const LABELS = {
  SUBMITTED: 'Submitted',
  AI_ANALYZED: 'AI analyzed',
  PENDING_APPROVAL: 'Review',
  ASSIGNED: 'Assigned',
  PICKED_UP: 'Picked up',
  IN_TRANSIT: 'In transit',
  DELIVERED: 'Delivered',
};

export default function LifecycleSteps({ status }) {
  const effective = status === 'OPEN_FOR_CLAIM' ? 'PENDING_APPROVAL' : status;
  const terminal = ['REJECTED', 'CANCELLED'].includes(status);
  const currentIndex = FLOW.indexOf(effective);
  return (
    <div className="flex flex-wrap gap-2">
      {FLOW.map((step, index) => {
        const done = !terminal && currentIndex >= index;
        return (
          <span
            key={step}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              done ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-white text-slate-400'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${done ? 'bg-verified' : 'bg-slate-300'}`} />
            {LABELS[step]}
          </span>
        );
      })}
      {terminal && (
        <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700">
          {status === 'REJECTED' ? 'Rejected' : 'Cancelled'}
        </span>
      )}
    </div>
  );
}

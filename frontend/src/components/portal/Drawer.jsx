import { useEffect } from 'react';
import { X } from 'lucide-react';

export default function Drawer({ open, onClose, title, eyebrow, children, footer, width = 'max-w-xl' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1200] flex justify-end">
      <button type="button" aria-label="Close panel" className="absolute inset-0 bg-navy/40 backdrop-blur-[2px]" onClick={onClose} />
      <aside className={`relative flex h-full w-full ${width} flex-col bg-white shadow-2xl`}>
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
          <div>
            {eyebrow && <p className="eyebrow">{eyebrow}</p>}
            <h2 className="mt-1 text-xl font-bold text-navy">{title}</h2>
          </div>
          <button type="button" className="btn-ghost -mr-2 -mt-1 p-2" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="border-t border-slate-200 bg-canvas/60 px-6 py-4">{footer}</div>}
      </aside>
    </div>
  );
}

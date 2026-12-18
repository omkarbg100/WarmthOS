export default function PublicPageHero({ eyebrow, title, subtitle, image, imageAlt, imageCaption, actions, children }) {
  return (
    <section className="mx-auto max-w-7xl px-4 pb-6 pt-28">
      <div className="grid gap-6 xl:grid-cols-[1.15fr_1fr]">
        <div className="relative flex flex-col overflow-hidden rounded-3xl bg-navy p-6 text-white shadow-panel sm:p-9">
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-accent/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-28 right-24 h-64 w-64 rounded-full bg-verified/20 blur-3xl" />
          <div className="relative flex flex-1 flex-col">
            <p className="eyebrow">{eyebrow}</p>
            <h1 className="mt-4 max-w-2xl text-3xl font-extrabold leading-[1.08] tracking-tight sm:text-4xl lg:text-5xl">{title}</h1>
            <p className="mt-5 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">{subtitle}</p>
            {children}
            {actions && <div className="mt-7 flex flex-wrap gap-3">{actions}</div>}
          </div>
        </div>
        <div className="relative min-h-[300px] overflow-hidden rounded-3xl border border-slate-200 bg-white p-2 shadow-panel">
          <img src={image} alt={imageAlt} className="h-full min-h-[300px] w-full rounded-2xl object-cover" />
          {imageCaption && (
            <div className="absolute inset-x-4 bottom-4 rounded-2xl border border-white/20 bg-navy/80 p-3.5 text-white shadow-lg backdrop-blur">
              {typeof imageCaption === 'string' ? <p className="text-xs font-semibold">{imageCaption}</p> : imageCaption}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

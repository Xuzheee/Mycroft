function cardTone(tone) {
  if (tone === 'cyan') return 'border-cyan-500/30 text-cyan-200';
  if (tone === 'emerald') return 'border-emerald-500/25 text-emerald-200';
  if (tone === 'amber') return 'border-amber-500/25 text-amber-200';
  if (tone === 'rose') return 'border-rose-500/25 text-rose-200';
  return 'border-slate-700 text-slate-200';
}

export function OverviewKpiGrid({ cards }) {
  return (
    <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => (
        <article
          key={card.id}
          className={`ui-card ui-card-hover relative overflow-hidden rounded-2xl border bg-slate-900/75 p-4 ${cardTone(card.tone)}`}
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
          <p className="text-xs text-slate-500">{card.label}</p>
          <p className="mt-3 font-['JetBrains_Mono',monospace] text-3xl leading-none">{card.value}</p>
          <p className="mt-3 text-xs text-slate-400">{card.hint}</p>
        </article>
      ))}
    </section>
  );
}

'use client';

/**
 * Tab sederhana yang tersinkron dengan URL (/halaman/<tab>).
 * tabs: [{ id, label }]
 */
export default function PageTabs({ tabs, active, onChange, label }) {
  return (
    <div role="tablist" aria-label={label} className="mb-6 flex flex-wrap gap-1 border-b border-border">
      {tabs.map((t) => {
        const on = t.id === active;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.id)}
            className={`-mb-px min-h-[44px] border-b-2 px-3.5 text-[15px] transition-colors ${
              on
                ? 'border-primary font-semibold text-[#0B4F4A]'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

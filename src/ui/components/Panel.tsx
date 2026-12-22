import { useId, type ReactNode } from 'react';

interface PanelProps {
  title: string;
  /** Right side of the header: status, badges, small controls. */
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}

/**
 * A faceplate section: a titled header strip over a body. The title names the
 * region for assistive technology as well.
 */
export function Panel({ title, actions, className = '', children }: PanelProps) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className={`min-w-0 rounded-[3px] border border-bench-700 bg-bench-850/95 ${className}`}
    >
      <header className="flex min-h-9 items-center justify-between gap-3 border-b border-bench-700 bg-bench-900/85 px-3 py-1.5">
        <h2 id={headingId} className="truncate text-[13px] font-semibold text-bench-100">
          {title}
        </h2>
        {actions}
      </header>
      <div className="p-3">{children}</div>
    </section>
  );
}

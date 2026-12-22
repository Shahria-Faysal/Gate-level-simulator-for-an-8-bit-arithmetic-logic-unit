import type { ReactNode } from 'react';

export interface ControlButtonProps {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: 'default' | 'run' | 'active';
  title: string;
}

const TONE_CLASSES: Record<NonNullable<ControlButtonProps['tone']>, string> = {
  default: 'border-bench-600 bg-bench-800 text-bench-100 hover:border-bench-400 hover:bg-bench-700',
  run: 'border-signal/60 bg-signal-dim/50 text-signal hover:border-signal hover:bg-signal-dim',
  active: 'border-amber bg-amber-dim/70 text-amber hover:bg-amber-dim',
};

export function ControlButton({ label, icon, onClick, disabled = false, tone = 'default', title }: ControlButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-[3px] border px-3.5 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-amber disabled:cursor-not-allowed disabled:opacity-40 ${TONE_CLASSES[tone]}`}
    >
      {icon}
      {label}
    </button>
  );
}

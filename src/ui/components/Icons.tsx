import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

const common = {
  width: 14,
  height: 14,
  viewBox: '0 0 14 14',
  fill: 'currentColor',
  'aria-hidden': true,
  focusable: false,
} as const;

export function PlayIcon(props: IconProps) {
  return (
    <svg {...common} {...props}>
      <path d="M3 1.5v11l9-5.5z" />
    </svg>
  );
}

/** Play triangle followed by a bar: advance one step. */
export function StepIcon(props: IconProps) {
  return (
    <svg {...common} {...props}>
      <path d="M1.5 1.5v11l7.5-5.5z" />
      <rect x="10.5" y="1.5" width="2" height="11" />
    </svg>
  );
}

/** Two chevrons: run continuously. */
export function AutoIcon(props: IconProps) {
  return (
    <svg {...common} {...props}>
      <path d="M0.5 2v10l6-5z" />
      <path d="M7 2v10l6-5z" />
    </svg>
  );
}

export function PauseIcon(props: IconProps) {
  return (
    <svg {...common} {...props}>
      <rect x="2.5" y="1.5" width="3" height="11" />
      <rect x="8.5" y="1.5" width="3" height="11" />
    </svg>
  );
}

export function ResetIcon(props: IconProps) {
  return (
    <svg {...common} fill="none" stroke="currentColor" strokeWidth="1.6" {...props}>
      <path d="M2.4 7a4.6 4.6 0 1 0 1.5-3.4" />
      <path d="M1.8 1.4v3.2h3.2" />
    </svg>
  );
}

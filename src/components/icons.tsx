import type { SVGProps } from 'react'

/**
 * Six glyphs, drawn to match the ruled sheet: 1.5px strokes, square caps.
 * Each one marks a control that exists, never decoration.
 */
function base(props: SVGProps<SVGSVGElement>) {
  return {
    width: 16,
    height: 16,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'square' as const,
    'aria-hidden': true,
    focusable: 'false' as const,
    ...props,
  }
}

/** Light: a sun with eight rays, the same 1.5px stroke as the rest. */
export function SunIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <circle cx="8" cy="8" r="2.9" />
      <path d="M8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3.05 3.05l1.06 1.06M11.89 11.89l1.06 1.06M12.95 3.05l-1.06 1.06M4.11 11.89l-1.06 1.06" />
    </svg>
  )
}

/** Dark: a crescent, cut by an arc rather than a filled shape. */
export function MoonIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <path d="M12.4 9.9A5.3 5.3 0 0 1 6.1 3.6 5.3 5.3 0 1 0 12.4 9.9z" />
    </svg>
  )
}

export function ChevronDown(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <path d="M3.5 6l4.5 4.5L12.5 6" />
    </svg>
  )
}

export function SwapIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <path d="M5 2.5v11M5 13.5L2 10.5M5 13.5l3-3" />
      <path d="M11 13.5v-11M11 2.5l3 3M11 2.5l-3 3" />
    </svg>
  )
}

export function RefreshIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <path d="M13.5 8a5.5 5.5 0 1 1-1.7-3.97" />
      <path d="M13.75 2.25v3.5h-3.5" />
    </svg>
  )
}

export function CopyIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <rect x="5.5" y="5.5" width="8" height="8" />
      <path d="M10.5 5.5v-3h-8v8h3" />
    </svg>
  )
}

export function DownloadIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <path d="M8 2.5v8M8 10.5L5 7.5M8 10.5l3-3" />
      <path d="M2.5 13.5h11" />
    </svg>
  )
}

export function StarIcon({ filled = false, ...props }: SVGProps<SVGSVGElement> & { filled?: boolean }) {
  return (
    <svg {...base(props)} fill={filled ? 'currentColor' : 'none'}>
      <path d="M8 1.9l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.7l-3.8 2 .7-4.3-3.1-3 4.3-.6L8 1.9z" />
    </svg>
  )
}

export function CloseIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
    </svg>
  )
}

export function DirectionCaret({ direction, ...props }: SVGProps<SVGSVGElement> & { direction: 'up' | 'down' | 'flat' }) {
  if (direction === 'flat') {
    return (
      <svg {...base(props)}>
        <path d="M3 8h10" />
      </svg>
    )
  }
  return (
    <svg {...base(props)}>
      {direction === 'up' ? <path d="M8 13V3M8 3L4 7M8 3l4 4" /> : <path d="M8 3v10M8 13l4-4M8 13l-4-4" />}
    </svg>
  )
}

/** The nova: four points, drawn small enough to sit beside a label. */
export function SparkIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)} fill="currentColor" stroke="none" viewBox="0 0 16 16">
      <path d="M8 1.4 9.6 6.4 14.6 8 9.6 9.6 8 14.6 6.4 9.6 1.4 8 6.4 6.4Z" />
    </svg>
  )
}

export function PrinterIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <path d="M4.5 6.5h7v2h-7zM3 8.5h10v4H3zM5.5 12.5v2h5v-2" />
    </svg>
  )
}

export function SearchIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <circle cx="7" cy="7" r="4.2" />
      <path d="M10.2 10.2 14 14" />
    </svg>
  )
}

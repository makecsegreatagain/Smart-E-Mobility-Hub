import type { ReactNode } from 'react'

const symbols: Record<string, ReactNode> = {
  bolt: <path d="m13 2-9 12h7l-1 8 10-12h-7l1-8z" />,
  arrow: <><path d="M5 12h14m-6-6 6 6-6 6" /></>,
  back: <path d="M19 12H5m6 6-6-6 6-6" />,
  pin: <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
  bike: <><circle cx="5" cy="17" r="4" /><circle cx="19" cy="17" r="4" /><path d="m5 17 5-9 4 9H5m9 0 3-8m-8-1h3m4-3h2l1 12" /></>,
  parking: <><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M10 17V7h3a3 3 0 1 1 0 6h-3" /></>,
  plug: <><path d="M8 3v5m8-5v5m3 0H5v3a7 7 0 0 0 14 0V8Zm-7 10v3" /></>,
  battery: <><rect x="2" y="7" width="18" height="10" rx="2" /><path d="M22 11v2M6 10v4m4-4v4m4-4v4" /></>,
  warning: <><circle cx="12" cy="12" r="9" /><path d="M12 8v4m0 4h.01" /></>,
  map: <><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15" /></>,
  chart: <><path d="M4 3v17h17M9 16v-4m5 4V7m5 9v-6" /></>,
  payment: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M3 10h18m-14 5h4" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  user: <><circle cx="12" cy="8" r="3.5" /><path d="M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2" /></>,
}

export function Icon({ name, size = 20, className }: { name: keyof typeof symbols; size?: number; className?: string }) {
  return <svg aria-hidden="true" className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">{symbols[name]}</svg>
}

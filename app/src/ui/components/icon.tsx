const ICONS = {
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  back: <path d="m15 5-7 7 7 7" />,
  next: <path d="m9 5 7 7-7 7" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  star: <path d="m12 3 2.700 5.800 6.300.7-4.700 4.300 1.300 6.200L12 16.900 6.400 20l1.300-6.200L3 9.500l6.300-.7z" />,
  markets: <path d="M4 19V9M10 19V5M16 19v-7M21 19H3" />,
  portfolio: <><path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16" /></>,
  swing: <path d="m3 16 5-6 4 4 8-9M15 5h5v5" />,
  more: <path d="M4 7h16M4 12h16M4 17h16" />,
  pass: <path d="m5 12 5 5 9-10" />,
  fail: <path d="M7 7l10 10M17 7 7 17" />,
  devices: <path d="M4 11a8 8 0 0 1 14-4l2 2M20 4v5h-5M20 13a8 8 0 0 1-14 4l-2-2M4 20v-5h5" />,
  data: <><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v12c0 1.700 3 3 7 3s7-1.300 7-3V6M5 12c0 1.700 3 3 7 3s7-1.300 7-3" /></>,
  source: <path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1" />,
  sizing: <><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></>,
  config: <><path d="M5 7h8M17 7h2M5 17h2M11 17h8" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  tax: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />,
  appearance: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M6 6l1 1M17 17l1 1M18 6l-1 1M7 17l-1 1" /></>,
  backup: <path d="M6 3h8l4 4v14H6zM14 3v4h4" />,
}
export type IconName = keyof typeof ICONS
export const Icon = ({ name, className = 'size-6', fill = 'none' }: { name: IconName; className?: string; fill?: string }) => (
  <svg viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 ${className}`}>{ICONS[name]}</svg>
)

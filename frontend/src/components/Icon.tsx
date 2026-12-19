import type { ReactNode } from 'react';

export type IconName = 'home' | 'users' | 'calendar' | 'shield' | 'book' | 'file' | 'external' | 'settings' | 'bell' | 'search' | 'plus' | 'arrow' | 'left' | 'right' | 'clock' | 'alert' | 'menu' | 'close' | 'check' | 'calendar-plus';

const paths: Record<IconName, ReactNode> = {
  home: <><path d="m3 10 9-7 9 7v10H14v-6h-4v6H3z"/></>,
  users: <><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v2"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 10h18"/></>,
  shield: <><path d="m12 3 8 3v6c0 4-3.5 7.5-8 9-4.5-1.5-8-5-8-9V6z"/><path d="m9 12 2 2 4-4"/></>,
  book: <><path d="M12 21c-3-3-6-3-9-2V4c3-1 6-1 9 2 3-3 6-3 9-2v15c-3-1-6-1-9 2zm0-15v15"/></>,
  file: <><path d="M6 3h8l4 4v14H6zM14 3v5h5M9 13h6m-6 4h6"/></>,
  external: <><path d="M14 4h6v6M20 4l-9 9M10 4H4v16h16v-6"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="m10 2-1 3-3 1-3 3 2 3-1 3 3 3 3-1 2 3 3-2 3-1 2-3-1-3 1-3-3-3-3 1-2-3z"/></>,
  bell: <><path d="M5 16h14l-2-3V8a5 5 0 0 0-10 0v5zm5 4h4"/></>,
  search: <><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  arrow: <path d="M5 12h14m-6-6 6 6-6 6"/>,
  left: <path d="m15 6-6 6 6 6"/>,
  right: <path d="m9 6 6 6-6 6"/>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/></>,
  alert: <><path d="M12 3 2 20h20zM12 9v4m0 3v1"/></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  check: <path d="m5 12 4 4 10-10"/>,
  'calendar-plus': <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 10h18m-9 2v7m-3.5-3.5h7"/></>,
};

export default function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

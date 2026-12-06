const drawings = {
  back: <path d="m12 5-7 7 7 7m-7-7h14"/>,
  forward: <path d="m12 5 7 7-7 7m-7-7h14"/>,
  account: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="9" r="2.5"/><path d="M6 18c.9-4.5 11.1-4.5 12 0"/></>,
  spark: <path d="M10 2c0 6-2 8-8 8 6 0 8 2 8 8 0-6 2-8 8-8-6 0-8-2-8-8Zm9 1v6m-3-3h6m-3 8v6m-3-3h6"/>,
  mic: <><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-3 0h6"/></>,
  send: <path d="M3 4 21 12 3 20l2-8zm2 8h10"/>,
  check: <><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  search: <><circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/></>,
  sort: <path d="M4 6h16M4 12h11M4 18h5"/>,
  chevron: <path d="m6 9 6 6 6-6"/>,
  more: <g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></g>,
  volume: <path d="M11 5 6 9H3v6h3l5 4zm4 4a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>,
  muted: <path d="M11 5 6 9H3v6h3l5 4zm4 4 6 6m0-6-6 6"/>,
  pause: <path d="M8 5v14m8-14v14"/>,
  download: <path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4"/>,
  fullscreen: <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>,
  play: <path d="m8 5 11 7-11 7z"/>,
  movie: <><path d="M3 9h18v11H3zM3 9V4h18v5M7 4l3 5m3-5 3 5"/><path d="m10 12 5 2-5 3z"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  history: <><path d="M3 12a9 9 0 1 1 2 6M3 7v5h5m4-5v5l3 2"/></>,
  sync: <><path d="M3 11a9 9 0 0 1 15-6l3 3m0-5v5h-5m5 5a9 9 0 0 1-15 6l-3-3m0 5v-5h5"/></>,
  flag: <path d="M5 21V4m0 1c4-4 8 4 14 0v10c-6 4-10-4-14 0"/>,
  portrait: <><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 5h2"/></>,
  progress: <><path d="M6 3h12M6 21h12M7 3v4l5 5 5-5V3M7 21v-4l5-5 5 5v4"/></>,
  storyboard: <><rect x="8" y="4" width="8" height="16" rx="2"/><path d="M4 6v12m16-12v12"/></>,
  attention: <><path d="m12 3 9 17H3zM12 9v4"/><circle cx="12" cy="16.5" r=".4"/></>,
  recovery: <path d="m14 6 4 4 3-3a6 6 0 0 1-8 8l-6 6-4-4 6-6a6 6 0 0 1 8-8z"/>,
  edit: <><path d="M3 5h16M3 10h13m-13 5h6m-5 5h4m7-6 4 4m-6 2 2-6 4-3 3 3-4 4z"/></>,
  delete: <><path d="M4 6h16M9 6V3h6v3M6 6l1 14h10l1-14m-8 3v8m4-8v8"/></>,
  signOut: <><path d="M11 4H4v16h7m4-13 5 5-5 5m5-5H9"/></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16"/>,
} as const;

export function LibraryIcon({ name }: { name: keyof typeof drawings }) {
  return <svg className="library-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{drawings[name]}</svg>;
}

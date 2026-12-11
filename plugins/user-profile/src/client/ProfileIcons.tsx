import type { TopPluginTile } from '../shared/protocol.ts'

export function SidebarProfileIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M5 20c1.6-3.6 4.1-5.4 7-5.4s5.4 1.8 7 5.4" />
    </svg>
  )
}

export function EditPenIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  )
}

export function LockTinyIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  )
}

export function GlobeTinyIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3.6 9h16.8M3.6 15h16.8" />
      <path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </svg>
  )
}

export function ShareTinyIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
      <polyline points="16 6 12 2 8 6" />
      <line x1="12" x2="12" y1="2" y2="15" />
    </svg>
  )
}

export function StackedWebsitesGraphic() {
  return (
    <svg width="144" height="68" viewBox="0 0 144 68" fill="none" aria-hidden="true">
      <g transform="rotate(-7 36 38)">
        <rect x="8" y="14" width="54" height="42" rx="7" fill="#18202c" />
        <circle cx="15" cy="21" r="1.6" fill="#4b5563" />
        <circle cx="20" cy="21" r="1.6" fill="#4b5563" />
        <rect x="14" y="28" width="28" height="3" rx="1.5" fill="#475569" />
        <rect x="14" y="34" width="38" height="2.5" rx="1.25" fill="#334155" />
      </g>
      <g transform="rotate(7 108 38)">
        <rect x="82" y="14" width="54" height="42" rx="7" fill="#ffffff" stroke="#e2e8f0" />
        <rect x="89" y="23" width="34" height="3" rx="1.5" fill="#cbd5e1" />
        <rect x="89" y="30" width="40" height="16" rx="3" fill="#eff6ff" />
      </g>
      <rect x="34" y="8" width="76" height="50" rx="8" fill="#ffffff" stroke="#dbe3ee" strokeWidth="1.2" />
      <rect x="41" y="15" width="18" height="4" rx="2" fill="#3b82f6" />
      <rect x="41" y="24" width="62" height="2.6" rx="1.3" fill="#cbd5e1" />
      <rect x="41" y="30" width="48" height="2.6" rx="1.3" fill="#e2e8f0" />
      <rect x="41" y="38" width="28" height="12" rx="3" fill="#eff6ff" />
      <rect x="73" y="38" width="30" height="12" rx="3" fill="#f8fafc" stroke="#e2e8f0" />
    </svg>
  )
}

export function PluginBrandIcon({ kind }: { kind: TopPluginTile['iconKind'] }) {
  if (kind === 'github') {
    return (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.27-.01-1.17-.02-2.13-3.2.69-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11.02 11.02 0 0 1 5.77 0c2.2-1.49 3.16-1.18 3.16-1.18.63 1.58.24 2.75.12 3.04.74.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14 0 1.54-.01 2.79-.01 3.17 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
      </svg>
    )
  }
  if (kind === 'figma') {
    return (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M8.5 2h3.5v7H8.5a3.5 3.5 0 1 1 0-7Z" fill="#F24E1E" />
        <path d="M12 2h3.5a3.5 3.5 0 1 1 0 7H12V2Z" fill="#FF7262" />
        <path d="M12 9h3.5a3.5 3.5 0 1 1 0 7H12V9Z" fill="#1ABCFE" />
        <path d="M8.5 9H12v7H8.5a3.5 3.5 0 1 1 0-7Z" fill="#A259FF" />
        <path d="M8.5 16H12v3.5a3.5 3.5 0 1 1-3.5-3.5Z" fill="#0ACF83" />
      </svg>
    )
  }
  if (kind === 'slack') {
    return (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="13" y="2.5" width="3.6" height="8" rx="1.8" fill="#2EB67D" />
        <circle cx="19.2" cy="8.7" r="1.8" fill="#2EB67D" />
        <rect x="13.5" y="13" width="8" height="3.6" rx="1.8" fill="#ECB22E" />
        <circle cx="15.3" cy="19.2" r="1.8" fill="#ECB22E" />
        <rect x="7.4" y="13.5" width="3.6" height="8" rx="1.8" fill="#E01E5A" />
        <circle cx="4.8" cy="15.3" r="1.8" fill="#E01E5A" />
        <rect x="2.5" y="7.4" width="8" height="3.6" rx="1.8" fill="#36C5F0" />
        <circle cx="8.7" cy="4.8" r="1.8" fill="#36C5F0" />
      </svg>
    )
  }
  if (kind === 'terminal') {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="2" y="3" width="24" height="22" rx="5.5" fill="#44474e" />
        <path d="M8.5 10.5L13 14L8.5 17.5" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <line x1="14.5" y1="17.5" x2="19.5" y2="17.5" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    )
  }
  if (kind === 'browser') {
    return (
      <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="#1677ff" strokeWidth="1.9" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M3.5 9.5h17M3.5 14.5h17M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18" />
      </svg>
    )
  }
  return (
    <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="#1677ff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4" />
      <circle cx="12" cy="12" r="4" />
    </svg>
  )
}

"use client";

export type MobileTab = "dispatch" | "forecast" | "routine" | "athome";

const MOBILE_TABS: Array<{ id: MobileTab; label: string }> = [
  { id: "dispatch", label: "Dispatch" },
  { id: "forecast", label: "Forecast" },
  { id: "routine", label: "Routine" },
  { id: "athome", label: "At Home" },
];

function MobileTabIcon({ tab }: { tab: MobileTab }) {
  if (tab === "dispatch") {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M4 5h16M4 10h10M4 15h16M4 20h7"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (tab === "forecast") {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M4 19V5M4 19h16M8 15v-4M13 15V8M18 15v-6"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (tab === "routine") {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.75" />
        <path d="M12 8v4l3 2" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface MobileBottomNavProps {
  activeTab: MobileTab;
  onSelectTab: (tab: MobileTab) => void;
}

/** Select one visible workspace section on narrow screens while preserving draft state. */
export function MobileBottomNav({ activeTab, onSelectTab }: MobileBottomNavProps) {
  return (
    <nav
      className="mobile-bottom-nav"
      aria-label="Primary sections"
      data-testid="mobile-bottom-nav"
    >
      {MOBILE_TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          className="mobile-nav-btn"
          aria-current={activeTab === tab.id ? "page" : undefined}
          onClick={() => onSelectTab(tab.id)}
        >
          <MobileTabIcon tab={tab.id} />
          <span>{tab.label}</span>
        </button>
      ))}
    </nav>
  );
}

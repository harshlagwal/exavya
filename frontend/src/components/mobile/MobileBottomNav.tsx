import {
  ClipboardList,
  Cookie,
  FileCheck2,
  History,
  LayoutDashboard,
  LogOut,
  Mic,
  MoreHorizontal,
  ShieldCheck,
  UserCircle,
  Webcam,
} from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { openCookieSettings } from "../../lib/consent/cookieConsent";
import { isProtectedPwaRoute } from "../../lib/pwa/registerServiceWorker";
import { MobileSheet } from "./MobileSheet";

export interface MobileBottomNavProps {
  onSignOut: () => void;
}

const PRIMARY_TABS = [
  { to: "/candidate/dashboard", label: "Home", Icon: LayoutDashboard },
  { to: "/candidate/assessments", label: "Exams", Icon: ClipboardList },
  { to: "/candidate/interview", label: "Interview", Icon: Mic },
  { to: "/candidate/interview-history", label: "History", Icon: History },
] as const;

const MORE_ITEMS = [
  { to: "/candidate/attempts", label: "Attempts & Results", Icon: History },
  { to: "/candidate/reports", label: "Examination Reports", Icon: FileCheck2 },
  { to: "/candidate/readiness", label: "System Readiness", Icon: Webcam },
  { to: "/candidate/appeals", label: "Appeals & Reviews", Icon: ShieldCheck },
  { to: "/candidate/profile", label: "Profile & Institution", Icon: UserCircle },
  { to: "/candidate/proctoring-policy", label: "Proctoring Policy", Icon: ShieldCheck },
] as const;

/**
 * Dedicated mobile bottom tab bar for Candidate Portal (<768px only).
 * Automatically hidden during active exams, live AI interviews, and companion sessions.
 */
export function MobileBottomNav({ onSignOut }: MobileBottomNavProps) {
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);

  if (isProtectedPwaRoute(location.pathname)) {
    return null;
  }

  const isMoreRouteActive = MORE_ITEMS.some((item) => location.pathname === item.to);

  return (
    <>
      <nav
        aria-label="Mobile Candidate Navigation"
        data-testid="mobile-bottom-nav"
        className="exavya-mobile-bottom-nav fixed inset-x-0 bottom-0 z-40 md:hidden border-t border-[#E2E7EF] bg-white/95 backdrop-blur-md shadow-[0_-4px_20px_rgba(20,35,59,0.06)]"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-stretch pt-1">
          {PRIMARY_TABS.map(({ to, label, Icon }) => {
            const active = location.pathname === to;
            return (
              <Link
                key={to}
                to={to}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-medium transition-[transform,color,background-color] duration-150 active:scale-[0.94] motion-reduce:transition-none ${
                  active ? "text-[#1877F2]" : "text-[#5B6779] hover:text-[#172B4D]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-1 h-0.5 w-5 rounded-full bg-[#1877F2] transition-[transform,opacity] duration-200 motion-reduce:transition-none ${
                    active ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0"
                  }`}
                />
                <Icon
                  className={`h-5 w-5 shrink-0 transition-transform duration-150 motion-reduce:transition-none ${
                    active ? "stroke-[2.2] scale-105" : "stroke-[1.75]"
                  }`}
                  aria-hidden="true"
                />
                <span className="leading-none truncate max-w-full">{label}</span>
              </Link>
            );
          })}

          <button
            type="button"
            aria-label="More navigation options"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen(true)}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-medium transition-[transform,color] duration-150 active:scale-[0.95] cursor-pointer ${
              moreOpen || isMoreRouteActive ? "text-[#1877F2]" : "text-[#5B6779] hover:text-[#172B4D]"
            }`}
          >
            <MoreHorizontal className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="leading-none">More</span>
          </button>
        </div>
      </nav>

      <MobileSheet
        open={moreOpen}
        title="More"
        onClose={() => setMoreOpen(false)}
        testId="mobile-more-sheet"
      >
        <div className="p-3 space-y-1">
          {MORE_ITEMS.map(({ to, label, Icon }) => {
            const active = location.pathname === to;
            return (
              <Link
                key={to}
                to={to}
                onClick={() => setMoreOpen(false)}
                className={`flex min-h-[48px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-[#E8F0FE] text-[#1877F2]"
                    : "text-[#172B4D] hover:bg-[#F5F7FA]"
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}

          <div role="separator" className="my-2 h-px bg-[#E2E7EF]" />

          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              openCookieSettings();
            }}
            className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-[#172B4D] hover:bg-[#F5F7FA] transition-colors cursor-pointer"
          >
            <Cookie className="h-5 w-5 shrink-0 text-[#5B6779]" aria-hidden="true" />
            <span>Cookie Settings</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              onSignOut();
            }}
            className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
          >
            <LogOut className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </MobileSheet>
    </>
  );
}

import {
  Accessibility,
  ArrowRight,
  BookOpen,
  ChevronDown,
  Cookie,
  FileText,
  LifeBuoy,
  Lock,
  Mic,
  QrCode,
  ShieldCheck,
  User,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { openCookieSettings } from "../../lib/consent/cookieConsent";
import { ExavyaLogo } from "../brand/ExavyaLogo";

export interface NavbarProps {
  onSectionSelect: (sectionId: string) => void;
}

const FEATURE_COLUMNS: Array<{
  heading: string;
  items: Array<{ sectionId: string; label: string }>;
}> = [
  {
    heading: "Assessment Engine",
    items: [
      { sectionId: "platform", label: "Platform overview" },
      { sectionId: "how-it-works", label: "How it works" },
      { sectionId: "how-it-works", label: "Server timer & autosave" },
      { sectionId: "accessibility", label: "Accessibility (WCAG 2.2)" },
    ],
  },
  {
    heading: "Integrity & Staff",
    items: [
      { sectionId: "proctoring", label: "Monitoring & SEB" },
      { sectionId: "proctoring", label: "Phone QR companion" },
      { sectionId: "operations", label: "Appeals & human review" },
      { sectionId: "operations", label: "Staff Operations (MFA)" },
    ],
  },
];

const TRUST_COLUMNS = [
  {
    heading: "Security & Standards",
    items: [
      { to: "/security", label: "Security Architecture", icon: Lock },
      { to: "/proctoring-notice", label: "Proctoring Notice", icon: ShieldCheck },
      { to: "/accessibility", label: "Accessibility Statement", icon: Accessibility },
    ],
  },
  {
    heading: "Policies & Support",
    items: [
      { to: "/privacy", label: "Privacy Policy", icon: ShieldCheck },
      { to: "/cookies", label: "Cookie Policy", icon: Cookie },
      { to: "/terms", label: "Terms of Use", icon: FileText },
      { to: "/support", label: "Help & Support", icon: LifeBuoy },
    ],
  },
] as const;

const TRUST_ITEMS = [
  { to: "/security", label: "Security Architecture", icon: Lock },
  { to: "/proctoring-notice", label: "Proctoring Notice", icon: ShieldCheck },
  { to: "/privacy", label: "Privacy Policy", icon: ShieldCheck },
  { to: "/cookies", label: "Cookie Policy", icon: Cookie },
  { to: "/terms", label: "Terms of Use", icon: FileText },
  { to: "/accessibility", label: "Accessibility Statement", icon: Accessibility },
  { to: "/support", label: "Help & Support", icon: LifeBuoy },
] as const;

export function ExavyaCompactNavbar({ onSectionSelect }: NavbarProps) {
  const [openMenu, setOpenMenu] = useState<"features" | "trust" | "signin" | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [visible, setVisible] = useState(true);
  const [isAtTop, setIsAtTop] = useState(true);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const lastScrollY = useRef(0);

  const openWithIntent = (menu: "features" | "trust") => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setOpenMenu(menu);
  };

  const scheduleClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      setOpenMenu((prev) => (prev === "signin" ? prev : null));
    }, 120);
  };

  useEffect(
    () => () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    const handleScroll = () => {
      const currentY = window.scrollY || 0;
      const atTop = currentY < 72;
      setIsAtTop(atTop);

      if (atTop) {
        setVisible(true);
      } else if (currentY > lastScrollY.current + 6 && currentY > 96) {
        setVisible(false);
        setOpenMenu(null);
        setMobileOpen(false);
      } else if (currentY < lastScrollY.current - 4) {
        setVisible(true);
      }
      lastScrollY.current = currentY;
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setMobileOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenu(null);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  const handleSection = (sectionId: string) => {
    setOpenMenu(null);
    setMobileOpen(false);
    onSectionSelect(sectionId);
  };

  return (
    <div
      ref={wrapperRef}
      className={`fixed top-0 inset-x-0 z-50 px-4 sm:px-6 pointer-events-none transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isAtTop ? "pt-3" : "pt-3"
      } ${visible ? "translate-y-0 opacity-100" : "-translate-y-full opacity-0"}`}
    >
      {/* Google/Meta Light Dual-State Navbar */}
      <header
        onMouseLeave={scheduleClose}
        className={`relative pointer-events-auto mx-auto flex items-center justify-between transition-[max-width,height,background-color,border-color,box-shadow] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isAtTop
            ? "w-full max-w-6xl h-14 px-2 sm:px-4 rounded-xl bg-transparent border border-transparent shadow-none"
            : "w-full max-w-[760px] h-11 px-3 rounded-xl bg-white/95 border border-[#DADCE0] gap-2 shadow-[0_8px_24px_rgba(32,33,36,0.08)] backdrop-blur-md"
        }`}
      >
        {/* Left: mobile trigger + logo */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="group md:hidden inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DADCE0] bg-white text-[#202124] hover:bg-[#F8F9FA] transition-colors cursor-pointer"
          >
            <svg
              className="pointer-events-none"
              width={16}
              height={16}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path
                d="M4 12L20 12"
                className="origin-center -translate-y-[6px] transition-transform duration-250 ease-[cubic-bezier(.5,.85,.25,1.1)] group-aria-expanded:translate-y-0 group-aria-expanded:rotate-[315deg]"
              />
              <path
                d="M4 12H20"
                className="origin-center transition-transform duration-250 ease-[cubic-bezier(.5,.85,.25,1.8)] group-aria-expanded:rotate-45"
              />
              <path
                d="M4 12H20"
                className="origin-center translate-y-[6px] transition-transform duration-250 ease-[cubic-bezier(.5,.85,.25,1.1)] group-aria-expanded:translate-y-0 group-aria-expanded:rotate-[135deg]"
              />
            </svg>
          </button>

          <Link to="/" aria-label="Exavya Home" className="shrink-0">
            <ExavyaLogo variant="full" size="sm" />
          </Link>
        </div>

        {/* Center: compact nav links with clean white popovers */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => handleSection("platform")}
            className="rounded-lg px-2.5 py-1 text-xs font-medium text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4] transition-colors cursor-pointer"
          >
            Platform
          </button>

          <div onMouseEnter={() => openWithIntent("features")}>
            <button
              type="button"
              aria-expanded={openMenu === "features"}
              onClick={() => setOpenMenu((m) => (m === "features" ? null : "features"))}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                openMenu === "features"
                  ? "text-[#1877F2] bg-[#E8F0FE]"
                  : "text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4]"
              }`}
            >
              <span>Features</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  openMenu === "features" ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </button>
          </div>

          <Link
            to="/ai-interview"
            onClick={() => {
              setOpenMenu(null);
              setMobileOpen(false);
            }}
            className="rounded-lg px-2.5 py-1 text-xs font-medium text-[#1877F2] hover:text-[#172B4D] hover:bg-[#E8F0FE] transition-colors whitespace-nowrap"
          >
            AI Interview
          </Link>

          <button
            type="button"
            onClick={() => handleSection("proctoring")}
            className="rounded-lg px-2.5 py-1 text-xs font-medium text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4] transition-colors cursor-pointer whitespace-nowrap"
          >
            Monitoring &amp; SEB
          </button>

          <div onMouseEnter={() => openWithIntent("trust")}>
            <button
              type="button"
              aria-expanded={openMenu === "trust"}
              onClick={() => setOpenMenu((m) => (m === "trust" ? null : "trust"))}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                openMenu === "trust"
                  ? "text-[#1877F2] bg-[#E8F0FE]"
                  : "text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4]"
              }`}
            >
              <span>Trust &amp; Legal</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  openMenu === "trust" ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </button>
          </div>
        </nav>

        {/* Wide Centered Mega-Menu: Features */}
        {openMenu === "features" && (
          <div
            onMouseEnter={() => openWithIntent("features")}
            className="hidden md:grid absolute left-1/2 -translate-x-1/2 top-full mt-2.5 w-[min(780px,calc(100vw-2rem))] rounded-2xl border border-[#DBEAFE] bg-white p-5 shadow-[0_20px_50px_rgba(23,43,77,0.14)] grid-cols-12 gap-6 text-[#172B4D] animate-slide-fade"
          >
            {/* Left highlight cards */}
            <div className="col-span-5 flex flex-col gap-3">
              <Link
                to="/ai-interview"
                onClick={() => setOpenMenu(null)}
                className="group relative overflow-hidden rounded-xl border border-[#1E3A8A]/20 bg-black-blue-liquid p-4 text-white transition-transform duration-200 hover:-translate-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 border border-white/20">
                    <Mic className="h-4 w-4 text-white" aria-hidden="true" />
                  </span>
                  <span className="rounded-full bg-[#1877F2] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                    New
                  </span>
                </div>
                <p className="mt-3 text-sm font-semibold text-white">AI Voice Interview</p>
                <p className="mt-1 text-xs text-white/75 leading-relaxed">
                  Real-time voice studio in English, Hindi &amp; Hinglish.
                </p>
              </Link>

              <button
                type="button"
                onClick={() => handleSection("proctoring")}
                className="group rounded-xl border border-[#DBEAFE] bg-[#F5F8FF] p-4 text-left transition-colors hover:border-[#93C5FD] hover:bg-[#EFF6FF] cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white border border-[#DBEAFE] text-[#1877F2]">
                    <QrCode className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <ArrowRight
                    className="h-3.5 w-3.5 text-[#1877F2] transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-2.5 text-sm font-semibold text-[#172B4D]">
                  Proctored Exams &amp; QR
                </p>
                <p className="mt-0.5 text-xs text-[#5B6779] leading-relaxed">
                  Server-timed assessments with phone camera pairing.
                </p>
              </button>
            </div>

            {/* Right clean link columns */}
            <div className="col-span-7 grid grid-cols-2 gap-6 py-1">
              {FEATURE_COLUMNS.map((col) => (
                <div key={col.heading} className="space-y-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1877F2]">
                    {col.heading}
                  </p>
                  <ul className="space-y-1">
                    {col.items.map((item) => (
                      <li key={item.label}>
                        <button
                          type="button"
                          onClick={() => handleSection(item.sectionId)}
                          className="w-full rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-[#172B4D] hover:bg-[#F5F8FF] hover:text-[#1877F2] transition-colors cursor-pointer"
                        >
                          {item.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Wide Centered Mega-Menu: Trust & Legal */}
        {openMenu === "trust" && (
          <div
            onMouseEnter={() => openWithIntent("trust")}
            className="hidden md:grid absolute left-1/2 -translate-x-1/2 top-full mt-2.5 w-[min(700px,calc(100vw-2rem))] rounded-2xl border border-[#DBEAFE] bg-white p-5 shadow-[0_20px_50px_rgba(23,43,77,0.14)] grid-cols-12 gap-6 text-[#172B4D] animate-slide-fade"
          >
            {/* Left privacy highlight card */}
            <div className="col-span-5 flex flex-col justify-between rounded-xl border border-[#DBEAFE] bg-[#F5F8FF] p-4">
              <div>
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white border border-[#DBEAFE] text-[#1877F2]">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </span>
                <p className="mt-3 text-sm font-semibold text-[#172B4D]">
                  Privacy-First &amp; DPDP 2023 Ready
                </p>
                <p className="mt-1.5 text-xs text-[#5B6779] leading-relaxed">
                  No advertising cookies. Camera recording stays off by default, and analytics runs
                  only with your consent.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  openCookieSettings();
                }}
                className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-white px-3 py-2 text-xs font-semibold text-[#1877F2] hover:bg-[#E8F0FE] transition-colors cursor-pointer"
              >
                <Cookie className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Manage Cookie Settings</span>
              </button>
            </div>

            {/* Right clean policy columns */}
            <div className="col-span-7 grid grid-cols-2 gap-6 py-1">
              {TRUST_COLUMNS.map((col) => (
                <div key={col.heading} className="space-y-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1877F2]">
                    {col.heading}
                  </p>
                  <ul className="space-y-1">
                    {col.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <li key={item.to}>
                          <Link
                            to={item.to}
                            onClick={() => setOpenMenu(null)}
                            className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium text-[#172B4D] hover:bg-[#F5F8FF] hover:text-[#1877F2] transition-colors"
                          >
                            <Icon className="h-3.5 w-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
                            <span>{item.label}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Right: Meta-blue Sign in dropdown */}
        <div className="relative shrink-0">
          <button
            type="button"
            aria-expanded={openMenu === "signin"}
            aria-haspopup="menu"
            onClick={() => setOpenMenu((m) => (m === "signin" ? null : "signin"))}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1877F2] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#166FE5] transition-colors cursor-pointer"
          >
            <span>Sign in</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-200 ${
                openMenu === "signin" ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>

          {openMenu === "signin" && (
            <div
              role="menu"
              className="absolute right-0 mt-2.5 w-60 rounded-xl border border-[#DADCE0] bg-white p-1.5 shadow-xl text-[#202124]"
            >
              <Link
                to="/login"
                role="menuitem"
                onClick={() => setOpenMenu(null)}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm hover:bg-[#F8F9FA] transition-colors"
              >
                <User className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
                <div>
                  <p className="text-[13px] font-medium text-[#202124]">Candidate Sign In</p>
                  <p className="text-[11px] text-[#5F6368]">Take assigned assessments</p>
                </div>
              </Link>
              <Link
                to="/staff/login"
                role="menuitem"
                onClick={() => setOpenMenu(null)}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm hover:bg-[#F8F9FA] transition-colors"
              >
                <ShieldCheck className="h-4 w-4 text-[#1E8E3E]" aria-hidden="true" />
                <div>
                  <p className="text-[13px] font-medium text-[#202124]">Staff Sign In</p>
                  <p className="text-[11px] text-[#5F6368]">Operations &amp; proctor review</p>
                </div>
              </Link>
            </div>
          )}
        </div>
      </header>

      {/* Mobile compact popover */}
      {mobileOpen && (
        <div className="pointer-events-auto md:hidden mt-2 mx-auto max-w-4xl rounded-xl border border-[#DADCE0] bg-white p-3 flex flex-col gap-1 text-[#202124] shadow-xl">
          <Link
            to="/ai-interview"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg px-3 py-2 text-left text-sm font-semibold text-[#1877F2] hover:bg-[#E8F0FE]"
          >
            AI Interview
          </Link>
          <button
            type="button"
            onClick={() => handleSection("platform")}
            className="rounded-lg px-3 py-2 text-left text-sm font-medium text-[#202124] hover:bg-[#F8F9FA] cursor-pointer"
          >
            Platform
          </button>
          <div role="separator" className="my-1 h-px bg-[#E8EAED]" />
          <p className="px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-[#5F6368]">
            Features
          </p>
          {FEATURE_COLUMNS.flatMap((col) => col.items).map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => handleSection(item.sectionId)}
              className="rounded-lg px-3 py-1.5 text-left text-sm text-[#202124] hover:bg-[#F8F9FA] cursor-pointer"
            >
              {item.label}
            </button>
          ))}
          <div role="separator" className="my-1 h-px bg-[#E8EAED]" />
          <p className="px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-[#5F6368]">
            Trust &amp; Legal
          </p>
          {TRUST_ITEMS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-1.5 text-sm text-[#202124] hover:bg-[#F8F9FA] flex items-center gap-2"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#5F6368]" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default ExavyaCompactNavbar;

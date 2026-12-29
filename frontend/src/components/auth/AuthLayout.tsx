import { ArrowLeft } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { Link } from "react-router-dom";
import { openCookieSettings } from "../../lib/consent/cookieConsent";
import { useDashboardMotion } from "../../lib/motion/useDashboardMotion";
import { ExavyaLogo } from "../brand/ExavyaLogo";
import { AuthAtmosphere } from "./AuthAtmosphere";
import { AuthCarousel } from "./AuthCarousel";
import { AUTH_SLIDES, STAFF_AUTH_SLIDES } from "./authSlides";

export function AuthLayout({
  children,
  mode = "candidate",
}: {
  children: ReactNode;
  mode?: "candidate" | "staff";
}) {
  const formRef = useRef<HTMLDivElement>(null);
  useDashboardMotion(formRef, {
    hero: "[data-auth='card']",
  });

  return (
    <div className="min-h-dvh md:min-h-screen bg-[#FFFFFF] text-[#172033] flex flex-col md:grid lg:grid-cols-12 lg:p-4 gap-0">
      {/* Compact branded mobile header (<768px only) */}
      <header className="md:hidden sticky top-0 z-30 flex items-center justify-between gap-3 bg-white/92 backdrop-blur-md border-b border-[#E2E8F0] px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Link to="/" aria-label="Exavya Home" className="inline-flex min-h-[44px] items-center">
          <ExavyaLogo variant="full" size="sm" />
        </Link>
        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center gap-1.5 px-2 text-xs font-medium text-[#475569] hover:text-[#172B4D] transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Home</span>
        </Link>
      </header>

      {/* Left floating brand-blue starry showcase panel (tablet & desktop unchanged) */}
      <aside className="hidden md:flex relative overflow-hidden lg:col-span-6 xl:col-span-7 lg:rounded-[24px] bg-[linear-gradient(155deg,#1877F2_0%,#1D4ED8_52%,#1E3A8A_100%)] text-white px-6 py-6 sm:px-10 lg:px-12 lg:py-9 flex-col justify-between min-h-[380px] lg:min-h-[calc(100vh-2rem)]">
        <AuthAtmosphere mode={mode} />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <Link to="/" aria-label="Exavya Home">
            <ExavyaLogo variant="white" size="md" />
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-white/85 hover:text-white transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to website</span>
          </Link>
        </div>

        <div className="relative z-10 mt-10 mb-auto pt-4 lg:pt-8 max-w-lg w-full">
          <AuthCarousel slides={mode === "staff" ? STAFF_AUTH_SLIDES : AUTH_SLIDES} />
        </div>

        <p className="relative z-10 hidden lg:block text-xs text-white/70">
          Assess. Verify. Advance. · Server-authoritative online assessments.
        </p>
      </aside>

      {/* Right form panel */}
      <main
        ref={formRef}
        className="flex-1 lg:col-span-6 xl:col-span-5 flex flex-col justify-between px-5 pt-6 pb-[max(1.75rem,env(safe-area-inset-bottom))] md:px-6 md:py-8 sm:px-10 lg:px-12 bg-white"
      >
        <div
          data-auth="card"
          className="md:my-auto mx-auto w-full max-w-[440px] max-md:rounded-2xl max-md:border max-md:border-[#E2E8F0] max-md:bg-white max-md:p-5 max-md:shadow-[0_4px_24px_-8px_rgba(15,23,42,0.08)]"
        >
          {children}
        </div>

        <footer className="mt-8 pt-6 border-t border-[#E2E8F0] mx-auto w-full max-w-[440px] flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-[#64748B]">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <Link to="/privacy" className="hover:text-[#2563EB] max-md:inline-flex max-md:min-h-[36px] max-md:items-center">
              Privacy Policy
            </Link>
            <Link to="/cookies" className="hover:text-[#2563EB] max-md:inline-flex max-md:min-h-[36px] max-md:items-center">
              Cookie Policy
            </Link>
            <button
              type="button"
              onClick={openCookieSettings}
              className="hover:text-[#2563EB] cursor-pointer max-md:inline-flex max-md:min-h-[36px] max-md:items-center"
            >
              Cookie Settings
            </button>
            <Link to="/terms" className="hover:text-[#2563EB] max-md:inline-flex max-md:min-h-[36px] max-md:items-center">
              Terms of Use
            </Link>
            <Link to="/accessibility" className="hover:text-[#2563EB] max-md:inline-flex max-md:min-h-[36px] max-md:items-center">
              Accessibility
            </Link>
            <Link to="/security" className="hover:text-[#2563EB] max-md:inline-flex max-md:min-h-[36px] max-md:items-center">
              Security
            </Link>
            <Link to="/support" className="hover:text-[#2563EB] max-md:inline-flex max-md:min-h-[36px] max-md:items-center">
              Help
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}

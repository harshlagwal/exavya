import { type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import BeamWordmarkFooter from "../../components/ui/beam-wordmark-footer";
import { ExavyaCompactNavbar } from "../../components/ui/navigation-menu-4";
import { openCookieSettings } from "../../lib/consent/cookieConsent";
import { SmoothScrollProvider, useSmoothScroll } from "../../lib/motion/SmoothScrollProvider";

function PublicLayoutInner({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { scrollToTarget } = useSmoothScroll();

  const scrollToSection = (sectionId: string) => {
    if (location.pathname !== "/") {
      navigate("/");
      window.setTimeout(() => {
        scrollToTarget(sectionId, { offset: -72 });
      }, 90);
      return;
    }
    scrollToTarget(sectionId, { offset: -72 });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F8FC] text-[#172033]">
      <ExavyaCompactNavbar onSectionSelect={scrollToSection} />

      <main className="flex-1">{children}</main>

      <BeamWordmarkFooter
        brand="exavya"
        wordmark="exavya"
        company="Exavya Assessment Platform"
        year={2026}
        cut={0.04}
        animate={false}
        background="#FFFFFF"
        ink="#202124"
        muted="#5F6368"
        accent="#2563EB"
        wordTop="#1E3A8A"
        wordFoot="#2563EB"
        fontSans='"Google Sans", "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif'
        socials={[]}
        credits={[
          {
            lead: "",
            label: "Assess. Verify. Advance.",
          },
        ]}
        columns={[
          {
            title: "Legal, Security & Support",
            links: [
              { label: "Privacy Policy", href: "/privacy" },
              { label: "Cookie Policy", href: "/cookies" },
              { label: "Cookie Settings", href: "#cookie-settings" },
              { label: "Terms of Use", href: "/terms" },
              { label: "Accessibility", href: "/accessibility" },
              { label: "Security", href: "/security" },
              { label: "Help & Support", href: "/support" },
            ],
          },
        ]}
        onLinkClick={(_label, href) => {
          if (href === "#cookie-settings") {
            openCookieSettings();
            return;
          }
          if (href && href.startsWith("/")) {
            navigate(href);
          }
        }}
      />
    </div>
  );
}

export function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <SmoothScrollProvider>
      <PublicLayoutInner>{children}</PublicLayoutInner>
    </SmoothScrollProvider>
  );
}

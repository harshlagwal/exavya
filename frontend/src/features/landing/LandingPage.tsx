import { Accessibility, ArrowRight, KeyRound, ShieldCheck } from "lucide-react";
import { useRef } from "react";
import { Link } from "react-router-dom";
import { PublicLayout } from "../../app/layouts/PublicLayout";
import { ColdEmailCrowdHero } from "../../components/ui/cold-email-crowd-hero";
import { ScrollReveal } from "../../components/ui/ScrollReveal";
import { EXAVYA_MOTION, gsap } from "../../lib/motion/gsapConfig";
import { useMotionScope } from "../../lib/motion/useMotionScope";
import { PublicReviewsSection } from "../feedback/PublicReviewsSection";
import { DashboardShowcaseSection } from "./DashboardShowcaseSection";
import { JourneyArcSection } from "./JourneyArcSection";
import { PlatformFlowDiagram } from "./PlatformFlowDiagram";

export function LandingPage() {
  const scopeRef = useRef<HTMLDivElement>(null);

  useMotionScope(scopeRef, () => {
    const mm = gsap.matchMedia();
    mm.add(
      {
        isDesktop: "(min-width: 768px)",
        isMobile: "(max-width: 767px)",
      },
      (context) => {
        const isMobile = Boolean(context.conditions?.isMobile);
        const cfg = isMobile ? EXAVYA_MOTION.mobile : EXAVYA_MOTION.desktop;

        if (!isMobile) {
          gsap.from("[data-motion='platform-heading']", {
            y: cfg.y,
            opacity: 0,
            duration: cfg.duration,
            ease: EXAVYA_MOTION.ease,
            clearProps: "transform,opacity",
            scrollTrigger: {
              trigger: "#platform",
              start: "top 86%",
              once: true,
            },
          });
        }

        gsap.from("[data-motion='trust-card']", {
          y: cfg.y,
          opacity: 0,
          duration: cfg.duration,
          stagger: cfg.stagger,
          ease: EXAVYA_MOTION.ease,
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: "#proctoring",
            start: "top 85%",
            once: true,
          },
        });
      },
    );
    return () => mm.revert();
  });

  return (
    <PublicLayout>
      <div ref={scopeRef}>
      {/* 1. Exavya Signal-Led Crowd Hero */}
      <ColdEmailCrowdHero />

      {/* Real Dashboard & Bento Showcase */}
      <ScrollReveal>
        <DashboardShowcaseSection />
      </ScrollReveal>

      {/* 2. Platform Architecture Flow (#platform) */}
      <section id="platform" className="bg-white py-20 border-b border-[#DADCE0]">
        <ScrollReveal className="mx-auto max-w-6xl px-4 sm:px-6">
          <div data-motion="platform-heading" className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-widest text-[#1877F2]">
              How Exavya Assessment Works
            </p>
            <h2 className="heading-sharp mt-2 text-2xl sm:text-4xl font-medium text-[#202124]">
              Engineered for exam integrity and candidate clarity.
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#5F6368] leading-relaxed">
              Every exam session runs through one server-controlled pipeline—from device readiness
              and instant answer persistence to proctor review.
            </p>
          </div>

          <PlatformFlowDiagram />
        </ScrollReveal>
      </section>

      {/* 3. Candidate & Staff Journeys (#how-it-works) */}
      <div id="how-it-works">
        <ScrollReveal>
          <JourneyArcSection />
        </ScrollReveal>
      </div>

      {/* 4. Trust, Proctoring, Accessibility & Staff Governance */}
      <section id="proctoring" className="bg-[#F8F9FA] py-20">
        <ScrollReveal className="mx-auto max-w-6xl px-4 sm:px-6">
          <div data-motion="platform-heading" className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-widest text-[#1877F2]">
              Safety, Accessibility &amp; Governance
            </p>
            <h2 className="heading-sharp mt-2 text-2xl sm:text-4xl font-medium text-[#202124]">
              Built with clear boundaries and human oversight.
            </h2>
          </div>

          <div className="mt-12 grid gap-10 md:grid-cols-3">
            <div data-motion="trust-card" className="space-y-3">
              <ShieldCheck className="h-5 w-5 text-[#1877F2]" aria-hidden="true" />
              <h3 className="text-base font-medium text-[#202124]">
                Browser Signals &amp; Optional SEB
              </h3>
              <p className="text-sm text-[#5F6368] leading-relaxed">
                Standard browsers track focus and camera readiness—or pair your phone via QR.
                High-stakes exams can require Safe Exam Browser for workstation lockdown.
              </p>
              <Link
                to="/proctoring-notice"
                className="inline-flex items-center gap-1 text-sm font-medium text-[#1877F2] hover:underline pt-1"
              >
                <span>Read monitoring notice</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div id="accessibility" data-motion="trust-card" className="space-y-3">
              <Accessibility className="h-5 w-5 text-[#1877F2]" aria-hidden="true" />
              <h3 className="text-base font-medium text-[#202124]">
                WCAG 2.2 AA &amp; DPDP 2023 Ready
              </h3>
              <p className="text-sm text-[#5F6368] leading-relaxed">
                Full keyboard navigation, clear focus indicators, reduced-motion support, and
                privacy-first defaults with recording off unless explicitly enabled.
              </p>
              <Link
                to="/accessibility"
                className="inline-flex items-center gap-1 text-sm font-medium text-[#1877F2] hover:underline pt-1"
              >
                <span>Accessibility statement</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div id="operations" data-motion="trust-card" className="space-y-3">
              <KeyRound className="h-5 w-5 text-[#1877F2]" aria-hidden="true" />
              <h3 className="text-base font-medium text-[#202124]">
                Staff Operations Console
              </h3>
              <p className="text-sm text-[#5F6368] leading-relaxed">
                Author question banks, inspect submitted student papers, review flagged attempts,
                and publish verified results behind mandatory authenticator MFA.
              </p>
              <Link
                to="/staff/login"
                className="inline-flex items-center gap-1 text-sm font-medium text-[#1877F2] hover:underline pt-1"
              >
                <span>Staff Operations Sign In</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </ScrollReveal>
      </section>
      <PublicReviewsSection />
      </div>
    </PublicLayout>
  );
}

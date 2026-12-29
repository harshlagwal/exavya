import { useEffect, useRef, useState } from "react";
import { AUTH_SLIDES, type AuthSlideData } from "./authSlides";

const AUTO_ROTATE_MS = 5500;
const RESUME_IDLE_MS = 5000;

export function AuthCarousel({ slides = AUTH_SLIDES }: { slides?: AuthSlideData[] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [manualAnnouncement, setManualAnnouncement] = useState("");
  const resumeTimerRef = useRef<number | null>(null);

  const prefersReducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    if (prefersReducedMotion || isPaused) return;

    const interval = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, AUTO_ROTATE_MS);

    return () => window.clearInterval(interval);
  }, [isPaused, prefersReducedMotion, slides.length]);

  useEffect(() => {
    return () => {
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
      }
    };
  }, []);

  const pauseWithIdleResume = () => {
    setIsPaused(true);
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
    }
  };

  const scheduleResume = () => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
    }
    resumeTimerRef.current = window.setTimeout(() => {
      setIsPaused(false);
    }, RESUME_IDLE_MS);
  };

  const selectSlide = (index: number) => {
    const wrapped = (index + slides.length) % slides.length;
    setActiveIndex(wrapped);
    setManualAnnouncement(
      `Slide ${wrapped + 1} of ${slides.length}: ${slides[wrapped].title}`,
    );
    pauseWithIdleResume();
    scheduleResume();
  };

  const slide = slides[activeIndex] ?? slides[0];

  return (
    <section
      aria-label="Exavya platform highlights"
      onMouseEnter={pauseWithIdleResume}
      onMouseLeave={scheduleResume}
      onFocusCapture={pauseWithIdleResume}
      onBlurCapture={scheduleResume}
      className="flex flex-col gap-7"
    >
      <div className="sr-only" aria-live="polite">
        {manualAnnouncement}
      </div>

      {/* Minimalist Kaaga-style editorial copy without data cards or clutter */}
      <div key={slide.id} className="animate-slide-fade min-h-[140px] flex flex-col justify-start">
        <h2 className="heading-sharp text-2xl sm:text-[34px] font-medium text-white max-w-[420px]">
          {slide.title}
        </h2>
        <p className="mt-3.5 text-sm sm:text-[15px] text-white/70 leading-relaxed max-w-[390px]">
          {slide.description}
        </p>
      </div>

      {/* Segmented animated progress lines */}
      <div className="flex items-center gap-2.5" role="group" aria-label="Slide pagination">
        {slides.map((s, idx) => {
          const active = idx === activeIndex;
          return (
            <button
              key={s.id}
              type="button"
              aria-label={`Show slide ${idx + 1} of ${slides.length}`}
              aria-current={active ? "true" : undefined}
              onClick={() => selectSlide(idx)}
              className="group relative h-8 flex items-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white rounded-sm"
            >
              <span className="block w-11 h-[2.5px] rounded-full bg-white/20 overflow-hidden transition-colors group-hover:bg-white/35">
                {active && (
                  <span
                    key={`${slide.id}-progress`}
                    className="block h-full w-full bg-white animate-line-fill"
                    style={{ animationPlayState: isPaused ? "paused" : "running" }}
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

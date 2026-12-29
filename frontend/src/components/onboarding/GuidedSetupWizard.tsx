import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../ui/Button";

export interface GuidedWizardStep {
  id: string;
  label: string;
  title: string;
  description: string;
  illustration: ReactNode;
  content: ReactNode;
  canProceed?: boolean;
  hint?: string;
}

interface GuidedSetupWizardProps {
  steps: GuidedWizardStep[];
  activeIndex: number;
  onIndexChange: (index: number) => void;
  finalAction: ReactNode;
  topMeta?: ReactNode;
}

/**
 * Reusable, accessible, keyboard-navigable step-by-step setup wizard.
 * Designed to match EXAVYA's crisp Navy / Cobalt / Teal / Ice aesthetic with
 * smooth 60fps directional slide transitions.
 */
export function GuidedSetupWizard({
  steps,
  activeIndex,
  onIndexChange,
  finalAction,
  topMeta,
}: GuidedSetupWizardProps) {
  const [direction, setDirection] = useState<"next" | "prev">("next");
  const safeIndex = Math.max(0, Math.min(activeIndex, steps.length - 1));
  const step = steps[safeIndex];
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === steps.length - 1;
  const canProceed = step?.canProceed ?? true;

  const goTo = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(nextIdx, steps.length - 1));
    if (clamped === safeIndex) return;
    setDirection(clamped > safeIndex ? "next" : "prev");
    onIndexChange(clamped);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.key === "ArrowRight" && !isLast && canProceed) {
        goTo(safeIndex + 1);
      } else if (e.key === "ArrowLeft" && !isFirst) {
        goTo(safeIndex - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (!step) return null;

  return (
    <div className="space-y-4">
      {/* Top stepper bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-0.5" role="tablist" aria-label="Setup steps">
          {steps.map((s, idx) => {
            const active = idx === safeIndex;
            const completed = idx < safeIndex;
            return (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`Step ${idx + 1}: ${s.label}`}
                onClick={() => goTo(idx)}
                className="inline-flex h-8 min-w-[28px] items-center justify-center px-1 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-[#1877F2]"
              >
                <span
                  className={`block h-2 rounded-full transition-[width,background-color] duration-300 ${
                    active
                      ? "w-8 bg-[#1877F2]"
                      : completed
                        ? "w-3 bg-[#14B8A6]"
                        : "w-2 bg-[#CBD5E1] hover:bg-[#94A3B8]"
                  }`}
                />
              </button>
            );
          })}
          <span className="ml-1.5 text-[11px] font-semibold text-[#5B6779] tabular-nums">
            {safeIndex + 1} / {steps.length}
          </span>
        </div>

        {topMeta && <div className="flex items-center gap-2">{topMeta}</div>}
      </div>

      {/* Animated step card body */}
      <div
        key={`${step.id}-${safeIndex}`}
        className={direction === "next" ? "gw-enter-next" : "gw-enter-prev"}
      >
        <div className="space-y-4">
          {step.illustration}

          <div className="space-y-1 text-center">
            <h3 className="text-lg font-semibold tracking-tight text-[#172B4D]">{step.title}</h3>
            <p className="mx-auto max-w-md text-xs sm:text-sm text-[#5B6779] leading-relaxed">
              {step.description}
            </p>
          </div>

          <div className="pt-1">{step.content}</div>
        </div>
      </div>

      {/* Footer navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
        <div>
          {!isFirst ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => goTo(safeIndex - 1)}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </Button>
          ) : (
            step.hint && <span className="text-[11px] text-[#5B6779]">{step.hint}</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!isFirst && step.hint && (
            <span className="hidden sm:inline text-[11px] text-[#5B6779] mr-1">{step.hint}</span>
          )}
          {isLast ? (
            finalAction
          ) : (
            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={!canProceed}
              onClick={() => goTo(safeIndex + 1)}
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

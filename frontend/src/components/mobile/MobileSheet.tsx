import { X } from "lucide-react";
import { type ReactNode, useEffect } from "react";

export interface MobileSheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
}

/**
 * Reusable Apple-inspired slide-up bottom sheet for mobile viewports (<768px).
 * Supports Escape key, backdrop dismiss, safe-area bottom inset, and reduced motion.
 */
export function MobileSheet({ open, title, onClose, children, testId }: MobileSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] md:hidden flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid={testId}
    >
      <div
        className="exavya-mobile-sheet-backdrop fixed inset-0 bg-[#14233B]/35 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="exavya-mobile-sheet-panel relative z-10 flex max-h-[85dvh] w-full flex-col rounded-t-3xl border-t border-[#E2E7EF] bg-white shadow-[0_-12px_40px_rgba(20,35,59,0.16)] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {/* Grab handle */}
        <div className="flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[#CBD5E1]" />
        </div>

        {/* Sheet Header */}
        <div className="flex items-center justify-between border-b border-[#F1F5F9] px-5 pb-3 pt-1 shrink-0">
          <h2 className="text-base font-semibold text-[#172B4D]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="inline-flex h-11 w-11 -mr-2 items-center justify-center rounded-full text-[#5B6779] hover:bg-[#F1F5F9] hover:text-[#172B4D] transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Sheet Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>
  );
}

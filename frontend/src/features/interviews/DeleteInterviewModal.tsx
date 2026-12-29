import { Trash2, X } from "lucide-react";
import { useEffect } from "react";
import { Button } from "../../components/ui/Button";

export interface DeleteInterviewModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  status?: string;
  description?: string;
  confirmLabel?: string;
  isPending?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}

export function DeleteInterviewModal({
  open,
  title,
  subtitle,
  status,
  description = "This permanently deletes the interview record, questions, transcript, and evaluations. This action cannot be undone.",
  confirmLabel = "Delete Permanently",
  isPending = false,
  error = null,
  onConfirm,
  onClose,
}: DeleteInterviewModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isPending) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isPending, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-interview-title"
      onClick={() => {
        if (!isPending) onClose();
      }}
    >
      <div
        className="relative w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          aria-label="Close delete confirmation"
          disabled={isPending}
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#172B4D] transition-colors disabled:opacity-50 cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="flex items-start gap-3.5 pr-6">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]">
            <Trash2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <h2 id="delete-interview-title" className="text-base font-bold text-[#172B4D]">
              Delete interview record?
            </h2>
            <p className="text-xs leading-relaxed text-[#5B6779]">{description}</p>
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-[#172B4D] truncate">{title}</span>
            {status && (
              <span className="rounded-full border border-[#CBD5E1] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#475569]">
                {status}
              </span>
            )}
          </div>
          {subtitle && <p className="text-xs text-[#64748B]">{subtitle}</p>}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]"
          >
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <Button type="button" variant="secondary" size="sm" disabled={isPending} onClick={onClose}>
            Keep Record
          </Button>
          <button
            type="button"
            disabled={isPending}
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#B91C1C] transition-colors disabled:opacity-60 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isPending ? "Deleting..." : confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

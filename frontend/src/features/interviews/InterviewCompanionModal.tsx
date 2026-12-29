import { RefreshCw, Smartphone, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";

interface InterviewCompanionModalProps {
  qrUrl: string;
  onClose: () => void;
  onRegenerate: () => void;
}

export function InterviewCompanionModal({
  qrUrl,
  onClose,
  onRegenerate,
}: InterviewCompanionModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
      <Card className="w-full max-w-sm p-6 space-y-4 bg-white">
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#172B4D]">
            <Smartphone className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
            <span>Pair Phone Camera (WebRTC)</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#5F6368] hover:text-[#172B4D] cursor-pointer"
            aria-label="Close QR modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex justify-center rounded-xl border border-[#E2E8F0] bg-white p-4">
          <QRCodeSVG value={qrUrl} size={180} />
        </div>
        <p className="text-xs text-[#5F6368] text-center">
          Scan on your phone (same Wi-Fi, HTTPS). Single-use 5-minute token; phone audio stays
          off so your laptop mic stays primary.
        </p>
        <div className="flex justify-center">
          <Button variant="secondary" size="sm" onClick={onRegenerate}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Regenerate QR Token</span>
          </Button>
        </div>
      </Card>
    </div>
  );
}

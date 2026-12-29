import { QrCode, VideoOff, Webcam } from "lucide-react";
import type { RefObject } from "react";

interface CandidateCameraPreviewProps {
  mode: "laptop" | "phone_camera" | "mobile";
  phoneConnected: boolean;
  camActive: boolean;
  camDenied: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  onPairPhone: () => void;
  onRetryCamera: () => void;
}

export function CandidateCameraPreview({
  mode,
  phoneConnected,
  camActive,
  camDenied,
  videoRef,
  onPairPhone,
  onRetryCamera,
}: CandidateCameraPreviewProps) {
  return (
    <div className="lg:col-span-4 space-y-2.5">
      <div className="flex items-center justify-between text-xs font-semibold text-[#5F6368]">
        <span className="inline-flex items-center gap-1.5">
          <Webcam className="h-3.5 w-3.5 text-[#1877F2]" aria-hidden="true" />
          <span>
            {mode === "phone_camera"
              ? phoneConnected
                ? "Phone Camera (WebRTC)"
                : "Phone Camera (Waiting)"
              : "Candidate Preview (Local)"}
          </span>
        </span>
        {mode === "phone_camera" && (
          <button
            type="button"
            onClick={onPairPhone}
            className="inline-flex items-center gap-1 text-[#1877F2] hover:underline cursor-pointer whitespace-nowrap max-md:min-h-[44px] max-md:px-1"
          >
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{phoneConnected ? "Re-pair" : "Show QR"}</span>
          </button>
        )}
      </div>

      <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-[#CBD5E1] bg-[#0F172A] flex items-center justify-center">
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className={`h-full w-full object-cover ${camActive ? "" : "opacity-0"}`}
        />
        {!camActive && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0F172A] text-slate-200 text-xs px-4 text-center">
            <VideoOff className="h-6 w-6 text-slate-400" aria-hidden="true" />
            <span>
              {camDenied
                ? "Camera blocked — allow camera in browser settings, then tap Retry. Audio & transcript stay active."
                : mode === "phone_camera"
                  ? "Scan QR on phone to connect WebRTC camera"
                  : "Camera preview inactive"}
            </span>
            {camDenied && mode !== "phone_camera" && (
              <button
                type="button"
                onClick={onRetryCamera}
                className="rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 max-md:min-h-[44px] max-md:px-4 text-[11px] font-medium text-white hover:bg-white/20 cursor-pointer"
              >
                Retry Camera
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

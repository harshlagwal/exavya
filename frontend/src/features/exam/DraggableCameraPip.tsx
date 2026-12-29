import { Minimize2, Maximize2, Move, Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { EvidenceCameraSource } from "../../lib/proctoring/useCameraProctoring";

interface DraggableCameraPipProps {
  stream: MediaStream | null;
  snapshotUrl: string | null;
  source: EvidenceCameraSource;
}

export function DraggableCameraPip({ stream, snapshotUrl, source }: DraggableCameraPipProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [minimized, setMinimized] = useState(false);
  const [pos, setPos] = useState({ x: 16, y: 80 });
  const dragRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ dragging: false, startX: 0, startY: 0, origX: 16, origY: 80 });

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (stream) {
      el.srcObject = stream;
      void el.play().catch(() => undefined);
    } else {
      el.srcObject = null;
    }
  }, [stream, minimized]);

  if (!stream && !snapshotUrl) {
    return null;
  }

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.dragging) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const maxW = typeof window !== "undefined" ? window.innerWidth - 220 : 1000;
    const maxH = typeof window !== "undefined" ? window.innerHeight - 170 : 700;
    setPos({
      x: Math.max(8, Math.min(maxW, dragRef.current.origX + dx)),
      y: Math.max(8, Math.min(maxH, dragRef.current.origY + dy)),
    });
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.dragging) {
      dragRef.current.dragging = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
    }
  };

  const label = source === "PHONE_COMPANION" ? "Phone WebRTC" : "Laptop Camera";

  return (
    <div
      style={{ transform: `translate3d(${pos.x}px, ${pos.y}px, 0)` }}
      className="fixed top-0 left-0 z-40 select-none touch-none rounded-2xl border border-[#CBD5E1] bg-white/95 shadow-xl backdrop-blur-md overflow-hidden transition-shadow"
      aria-label="Live candidate camera preview"
    >
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        className="flex items-center justify-between gap-2 bg-[#172B4D] px-3 py-1.5 text-[11px] font-medium text-white cursor-grab active:cursor-grabbing"
      >
        <span className="inline-flex items-center gap-1.5">
          <Move className="h-3 w-3 text-[#14B8A6]" aria-hidden="true" />
          <Video className="h-3 w-3 text-[#60A5FA]" aria-hidden="true" />
          <span>{label}</span>
        </span>
        <button
          type="button"
          aria-label={minimized ? "Expand camera preview" : "Minimize camera preview"}
          onClick={() => setMinimized((m) => !m)}
          className="rounded p-0.5 hover:bg-white/15 cursor-pointer"
        >
          {minimized ? <Maximize2 className="h-3 w-3" /> : <Minimize2 className="h-3 w-3" />}
        </button>
      </div>

      {!minimized && (
        <div className="w-48 h-36 bg-[#0F172A] relative flex items-center justify-center">
          {stream ? (
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className="h-full w-full object-cover -scale-x-100"
            />
          ) : snapshotUrl ? (
            <img
              src={snapshotUrl}
              alt="Companion camera feed"
              className="h-full w-full object-cover"
            />
          ) : null}
          <span className="absolute bottom-1.5 left-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white">
            <span className="h-1.5 w-1.5 rounded-full bg-[#14B8A6] animate-pulse" />
            Live
          </span>
        </div>
      )}
    </div>
  );
}

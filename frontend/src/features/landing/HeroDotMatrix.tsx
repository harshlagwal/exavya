import type { CSSProperties } from "react";

interface DotCell {
  cx: number;
  cy: number;
  kind: "base" | "ring" | "blink";
  dur?: string;
  delay?: string;
}

function buildDiagonalDots(corner: "top-left" | "bottom-right"): DotCell[] {
  const cols = 15;
  const rows = 11;
  const step = 20;
  const cells: DotCell[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Diagonal triangular taper matching context.dev corner matrix
      const keep = corner === "top-left" ? c + r <= 14 : c + r >= 10;
      if (!keep) continue;

      const hash = (r * 31 + c * 17 + (corner === "top-left" ? 3 : 11)) % 19;
      if (hash === 0 || hash === 5 || hash === 12) continue; // organic sparse gaps

      let kind: DotCell["kind"] = "base";
      if (hash === 2 || hash === 7 || hash === 14) {
        kind = "ring";
      } else if (hash === 3 || hash === 4 || hash === 8 || hash === 9 || hash === 13 || hash === 16 || hash === 18) {
        kind = "blink";
      }

      // Alternating downward (r) and upward (rows - r) wave combination with negative delay so it runs immediately
      const waveDown = r * 0.18 + c * 0.08;
      const waveUp = (rows - 1 - r) * 0.18 + c * 0.08;
      const phase = (c + r) % 2 === 0 ? waveDown : waveUp;
      const durVal = (1.9 + (hash % 4) * 0.35).toFixed(2);

      cells.push({
        cx: c * step + 10,
        cy: r * step + 10,
        kind,
        dur: `${durVal}s`,
        delay: `-${(phase % 2.4).toFixed(2)}s`,
      });
    }
  }
  return cells;
}

const TOP_LEFT_DOTS = buildDiagonalDots("top-left");
const BOTTOM_RIGHT_DOTS = buildDiagonalDots("bottom-right");

function DotMatrixCluster({
  dots,
  className,
  maskImage,
}: {
  dots: DotCell[];
  className: string;
  maskImage: string;
}) {
  return (
    <div
      className={`pointer-events-none absolute hidden sm:block ${className}`}
      style={{
        WebkitMaskImage: maskImage,
        maskImage,
      }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 300 220"
        className="w-[260px] h-[190px] lg:w-[320px] lg:h-[235px]"
        style={{ transform: "perspective(800px) rotateX(12deg)" }}
      >
        {dots.map((d, idx) => {
          if (d.kind === "ring") {
            return (
              <circle
                key={idx}
                cx={d.cx}
                cy={d.cy}
                r="4.2"
                fill="none"
                stroke="#93C5FD"
                strokeWidth="1.2"
                strokeOpacity="0.65"
              />
            );
          }
          if (d.kind === "blink") {
            return (
              <circle
                key={idx}
                cx={d.cx}
                cy={d.cy}
                r="4.4"
                fill="#1877F2"
                className="animate-dot-blink"
                style={
                  {
                    "--dot-dur": d.dur,
                    "--dot-delay": d.delay,
                  } as CSSProperties
                }
              />
            );
          }
          return (
            <circle
              key={idx}
              cx={d.cx}
              cy={d.cy}
              r="4.2"
              fill="#DBEAFE"
              fillOpacity="0.55"
            />
          );
        })}
      </svg>
    </div>
  );
}

export function HeroDotMatrix() {
  return (
    <>
      <DotMatrixCluster
        dots={TOP_LEFT_DOTS}
        className="top-14 left-2 lg:left-6"
        maskImage="radial-gradient(ellipse 90% 85% at 15% 15%, #000 40%, transparent 95%)"
      />
      <DotMatrixCluster
        dots={BOTTOM_RIGHT_DOTS}
        className="bottom-36 sm:bottom-44 right-2 lg:right-6"
        maskImage="radial-gradient(ellipse 90% 85% at 85% 85%, #000 40%, transparent 95%)"
      />
    </>
  );
}

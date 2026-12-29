type LogoVariant = "full" | "mark" | "mono-dark" | "white";
type LogoSize = "sm" | "md" | "lg";

interface ExavyaLogoProps {
  variant?: LogoVariant;
  size?: LogoSize;
  showWordmark?: boolean;
  className?: string;
  decorative?: boolean;
}

const MARK_SIZE_PX: Record<LogoSize, number> = {
  sm: 24,
  md: 32,
  lg: 40,
};

const TEXT_SIZE_CLASS: Record<LogoSize, string> = {
  sm: "text-base",
  md: "text-lg",
  lg: "text-xl",
};

export function ExavyaLogo({
  variant = "full",
  size = "md",
  showWordmark,
  className = "",
  decorative = false,
}: ExavyaLogoProps) {
  const px = MARK_SIZE_PX[size];
  const renderWordmark = showWordmark ?? variant !== "mark";

  const bgFill =
    variant === "white" ? "#FFFFFF" : variant === "mono-dark" ? "#172B4D" : "#2563EB";
  const barFill = variant === "white" ? "#172B4D" : "#FFFFFF";
  const checkStroke =
    variant === "mono-dark" ? "#FFFFFF" : variant === "white" ? "#14B8A6" : "#14B8A6";
  const wordmarkColor = variant === "white" ? "text-white" : "text-[#172B4D]";

  return (
    <span
      className={`inline-flex items-center gap-2.5 select-none ${className}`}
      aria-label={decorative ? undefined : "exavya"}
      aria-hidden={decorative ? true : undefined}
    >
      <svg
        width={px}
        height={px}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" fill={bgFill} />
        <rect x="7" y="9" width="14" height="2.6" rx="1.3" fill={barFill} />
        <rect x="7" y="14.7" width="18" height="2.6" rx="1.3" fill={barFill} />
        <rect x="7" y="20.4" width="11" height="2.6" rx="1.3" fill={barFill} />
        <path
          d="M20.5 21.7L22.3 23.5L25.8 19.6"
          stroke={checkStroke}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {renderWordmark && (
        <span className={`font-semibold tracking-tight lowercase ${TEXT_SIZE_CLASS[size]} ${wordmarkColor}`}>
          exavya
        </span>
      )}
    </span>
  );
}

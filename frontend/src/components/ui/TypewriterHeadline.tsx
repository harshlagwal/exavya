import { useEffect, useState } from "react";

interface TypewriterHeadlineProps {
  prefix: string;
  highlight: string;
  suffix?: string;
  className?: string;
}

export function TypewriterHeadline({
  prefix,
  highlight,
  suffix = "",
  className = "",
}: TypewriterHeadlineProps) {
  const fullText = `${prefix}${highlight}${suffix}`;
  const [count, setCount] = useState(() => {
    if (typeof window === "undefined") return fullText.length;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return fullText.length;
    return 0;
  });

  useEffect(() => {
    if (count >= fullText.length) return;
    // Start cleanly after initial render / intro settle
    const delay = count === 0 ? 350 : 28;
    const timer = window.setTimeout(() => {
      setCount((c) => Math.min(fullText.length, c + 1));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [count, fullText.length]);

  const prefixEnd = prefix.length;
  const highlightEnd = prefixEnd + highlight.length;

  const shownPrefix = fullText.slice(0, Math.min(count, prefixEnd));
  const shownHighlight =
    count > prefixEnd ? fullText.slice(prefixEnd, Math.min(count, highlightEnd)) : "";
  const shownSuffix = count > highlightEnd ? fullText.slice(highlightEnd, count) : "";
  const isTyping = count < fullText.length;

  return (
    <h1 className={className} aria-label={fullText}>
      <span>{shownPrefix}</span>
      {shownHighlight && <span className="text-[#1877F2]">{shownHighlight}</span>}
      <span>{shownSuffix}</span>
      <span
        aria-hidden="true"
        className={`inline-block w-[3px] h-[0.88em] align-[-0.08em] ml-1 rounded-full bg-[#1877F2] ${
          isTyping ? "opacity-100" : "animate-pulse opacity-80"
        }`}
      />
    </h1>
  );
}

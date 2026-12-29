export function ExavyaLoader({
  label = "Loading Exavya",
  fullScreen = false,
}: {
  label?: string;
  fullScreen?: boolean;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 ${
        fullScreen ? "min-h-screen bg-[#F5F8FC]" : "py-8"
      }`}
    >
      <div
        className="h-7 w-7 rounded-full border-2 border-[#E2E8F0] border-t-[#1877F2] animate-spin"
        aria-hidden="true"
      />
      <span className="text-sm font-medium text-[#64748B]">{label}</span>
    </div>
  );
}

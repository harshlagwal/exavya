import { Eye, EyeOff } from "lucide-react";
import { type InputHTMLAttributes, forwardRef, useState } from "react";

interface PasswordFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: string;
  error?: string;
  hint?: string;
}

export const PasswordField = forwardRef<HTMLInputElement, PasswordFieldProps>(
  ({ label, error, hint, id, className = "", ...props }, ref) => {
    const [visible, setVisible] = useState(false);
    const inputId = id ?? label.toLowerCase().replace(/[^a-z0-9]+/g, "-");

    return (
      <div className="flex flex-col gap-1.5">
        <label htmlFor={inputId} className="text-[13px] sm:text-sm font-medium text-[#172B4D]">
          {label}
        </label>
        <div className="relative">
          <input
            ref={ref}
            id={inputId}
            type={visible ? "text" : "password"}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
            className={`h-11 md:h-10 w-full rounded-lg border bg-white pl-3 pr-12 md:pr-10 text-base md:text-[15px] text-[#172033] placeholder:text-[#64748B] focus:outline-2 focus:outline-offset-0 focus:outline-[#2563EB] scroll-mt-24 ${
              error ? "border-[#B42318]" : "border-[#E2E8F0]"
            } ${className}`}
            {...props}
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            aria-pressed={visible}
            className="absolute right-0 md:right-2 top-1/2 -translate-y-1/2 inline-flex h-11 w-11 md:h-7 md:w-7 items-center justify-center rounded-md text-[#64748B] hover:text-[#172B4D] focus-visible:outline-2 focus-visible:outline-[#2563EB] cursor-pointer"
          >
            {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
        {hint && !error && (
          <p id={`${inputId}-hint`} className="text-xs text-[#64748B]">
            {hint}
          </p>
        )}
        {error && (
          <p id={`${inputId}-error`} role="alert" className="text-xs font-medium text-[#B42318]">
            {error}
          </p>
        )}
      </div>
    );
  },
);

PasswordField.displayName = "PasswordField";

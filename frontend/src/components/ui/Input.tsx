import { type InputHTMLAttributes, forwardRef } from "react";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, id, className = "", ...props }, ref) => {
    const inputId = id ?? label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    return (
      <div className="flex flex-col gap-1.5">
        <label htmlFor={inputId} className="text-sm font-medium text-[#14233B]">
          {label}
        </label>
        <input
          ref={ref}
          id={inputId}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
          className={`h-11 md:h-10 w-full rounded-lg border bg-white px-3 text-base md:text-[15px] text-[#172235] placeholder:text-[#5B6779] focus:outline-2 focus:outline-offset-0 focus:outline-[#1877F2] scroll-mt-24 ${
            error ? "border-[#B42318]" : "border-[#E2E7EF]"
          } ${className}`}
          {...props}
        />
        {hint && !error && (
          <p id={`${inputId}-hint`} className="text-xs text-[#5B6779]">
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

Input.displayName = "Input";

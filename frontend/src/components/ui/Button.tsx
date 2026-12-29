import { type ButtonHTMLAttributes, forwardRef } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "btn-liquid-glass text-white font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1877F2]",
  secondary:
    "bg-white hover:bg-[#F8F9FA] border border-[#DADCE0] text-[#202124] font-medium shadow-2xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1877F2]",
  ghost:
    "bg-transparent hover:bg-[#F1F3F4] text-[#202124] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1877F2]",
  danger:
    "bg-[#D93025] hover:bg-[#B3261E] text-white font-semibold shadow-2xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D93025]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-9 px-3.5 text-sm rounded-lg",
  md: "h-10 px-5 text-[15px] rounded-lg",
  lg: "h-11 px-6 text-base rounded-lg",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", size = "md", className = "", type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={`inline-flex items-center justify-center gap-2 transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] disabled:active:scale-100 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    />
  ),
);

Button.displayName = "Button";

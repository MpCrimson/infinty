import * as React from "react";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "gold" | "outline" | "ghost";
  size?: "default" | "sm" | "lg" | "icon";
}

const VARIANT_CLASSES: Record<NonNullable<ButtonProps["variant"]>, string> = {
  default:
    "bg-white text-black hover:bg-white/90 border border-transparent",
  gold:
    "bg-white text-black hover:bg-white/90 border border-transparent",
  outline:
    "border border-white/25 bg-black/50 text-white hover:border-white/55",
  ghost:
    "bg-transparent text-white hover:bg-white/10 border border-transparent",
};

const SIZE_CLASSES: Record<NonNullable<ButtonProps["size"]>, string> = {
  default: "h-11 px-5 text-sm",
  sm: "h-9 px-4 text-xs",
  lg: "h-12 px-7 text-base",
  icon: "h-10 w-10 p-0",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className = "", variant = "default", size = "default", type = "button", ...props },
    ref
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        className={`craft-btn inline-flex items-center justify-center gap-2 rounded-full font-medium disabled:pointer-events-none disabled:opacity-45 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim()}
        {...props}
      />
    );
  }
);

Button.displayName = "Button";

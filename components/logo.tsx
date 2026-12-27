import { AR } from "@/lib/strings.ar";
import { cn } from "@/lib/utils";

/** The mark: the letter meem, with the live moment as its dot. It takes the text's colour. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" data-testid="logo" className={cn("size-6 shrink-0", className)}>
      <path
        d="M18 21a11 11 0 1 1 11 11H16a7 7 0 0 0-7 7v3"
        fill="none"
        stroke="currentColor"
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="29" cy="21" r="4.2" fill="var(--live)" />
    </svg>
  );
}

/** The mark beside the name. */
export function Brand({ className }: { className?: string }) {
  return (
    <span dir="ltr" className={cn("flex shrink-0 items-center gap-1.5 font-heading font-bold", className)}>
      <Logo className="size-5 sm:size-6" />
      {AR.app.brand}
    </span>
  );
}

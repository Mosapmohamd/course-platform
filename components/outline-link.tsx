import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A link that looks like an outline button. buttonVariants alone carries both a
 * transparent and a visible border class, and only cn keeps the visible one, so
 * use this instead of calling it.
 */
export function OutlineLink({
  size = "sm",
  className,
  children,
  ...props
}: React.ComponentProps<"a"> & { size?: "sm" | "default" }) {
  return (
    <a {...props} className={cn(buttonVariants({ variant: "outline", size }), className)}>
      {children}
    </a>
  );
}

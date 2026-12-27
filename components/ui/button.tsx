import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "group/button inline-flex min-h-11 shrink-0 items-center justify-center rounded-[10px] border-2 border-transparent bg-clip-padding text-[0.95rem] font-semibold whitespace-nowrap transition-[transform,background-color,color,border-color] duration-150 select-none active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover",
        outline: "border-primary bg-background text-primary hover:bg-muted",
        secondary: "bg-secondary text-secondary-foreground hover:bg-border",
        ghost: "text-primary hover:bg-muted",
        destructive: "border-destructive/30 bg-background text-destructive hover:bg-destructive/10",
        link: "text-primary underline-offset-4 hover:underline",
        // On the blue band.
        white: "bg-background text-primary hover:bg-muted",
        deep: "bg-primary-hover text-primary-foreground hover:bg-primary-hover/80",
        live: "bg-live text-live-foreground hover:bg-live/90",
      },
      size: {
        default: "gap-1.5 px-4",
        sm: "gap-1 px-3 text-sm",
        lg: "min-h-14 gap-1.5 px-5 text-lg",
        icon: "size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }

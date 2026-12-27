import Link from "next/link";
import { Brand } from "@/components/logo";
import { SignOutButton } from "@/components/sign-out-button";
import { textDirection } from "@/lib/direction";
import { cn } from "@/lib/utils";

type HeroProps = {
  eyebrow?: React.ReactNode;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  aside?: React.ReactNode;
  children?: React.ReactNode;
};

/** The band's lower part: the page's title, its main actions and `aside`, a countdown or a live mark. */
export function Hero({ eyebrow, title, subtitle, aside, children }: HeroProps) {
  return (
    <div className="on-blue w-full bg-primary text-primary-foreground">
      <div
        className={cn("mx-auto grid w-full max-w-5xl items-end gap-6 px-5 pt-4 pb-8", aside && "md:grid-cols-[1.3fr_1fr]")}
      >
        <div className="min-w-0 space-y-2">
          {eyebrow}
          {title && (
            <h1
              dir={typeof title === "string" ? textDirection(title) : undefined}
              className="text-right text-[clamp(1.9rem,5vw,3rem)] leading-tight font-bold [overflow-wrap:anywhere]"
            >
              {title}
            </h1>
          )}
          {subtitle && <div className="max-w-prose [overflow-wrap:anywhere]">{subtitle}</div>}
          {children && <div className="flex flex-wrap gap-2.5 pt-3">{children}</div>}
        </div>
        {aside}
      </div>
    </div>
  );
}

/** The blue band at the top of every page: the name and who is signed in, then the hero. */
export function PageHeader({
  userName,
  home,
  ...hero
}: HeroProps & { userName?: string; home?: { href: string; label: string } }) {
  return (
    <header>
      <div className="on-blue w-full bg-primary text-primary-foreground">
        <div className="mx-auto flex min-h-16 w-full max-w-5xl flex-wrap items-center gap-x-2 gap-y-1 px-4 sm:gap-x-4 sm:px-5">
          <Brand className="gap-1 text-[0.85rem] sm:gap-1.5 sm:text-base" />
          {home && (
            <Link href={home.href} className="inline-flex min-h-11 items-center text-sm hover:underline">
              {home.label}
            </Link>
          )}
          {userName && (
            <div className="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-3">
              {/* Left out on a phone, so the band stays one line. */}
              <span
                data-testid="header-user"
                dir={textDirection(userName)}
                className="hidden min-w-0 truncate text-right text-sm sm:block"
              >
                {userName}
              </span>
              <SignOutButton />
            </div>
          )}
        </div>
      </div>
      {(hero.title || hero.eyebrow || hero.children) && <Hero {...hero} />}
    </header>
  );
}

/** The page under the band. */
export function PageBody({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mx-auto w-full max-w-5xl min-w-0 space-y-6 px-5 py-6", className)} {...props} />;
}

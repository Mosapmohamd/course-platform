import { Brand } from "@/components/logo";
import { AR } from "@/lib/strings.ar";

/** Sign in, join and reset: the band beside the form, above it and short on a phone. */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid flex-1 content-start md:grid-cols-[1.1fr_1fr] md:content-stretch">
      <header className="on-blue flex flex-col justify-between gap-5 bg-primary px-5 pt-6 pb-7 text-primary-foreground md:gap-10 md:px-12 md:py-12">
        <Brand className="self-end text-lg md:text-xl" />
        <div className="space-y-3">
          <h1 className="max-w-[14ch] text-[clamp(1.7rem,4vw,2.9rem)] leading-tight font-bold">{AR.app.tagline}</h1>
          <p className="max-w-[38ch] md:text-lg">{AR.app.description}</p>
        </div>
      </header>
      <main className="flex flex-col items-center justify-start px-5 py-6 md:justify-center">
        <div className="w-full max-w-100 space-y-4 [&_[data-slot=card-title]]:text-2xl [&_[data-slot=card]]:overflow-visible [&_[data-slot=card]]:py-0 [&_[data-slot=card]]:ring-0 [&_[data-slot=card]]:[--card-spacing:--spacing(0)] [&_[data-slot=card]]:gap-4 [&_[data-slot=card]]:max-w-full [&_button[type=submit]]:min-h-12 [&_input]:min-h-12">
          {children}
        </div>
      </main>
    </div>
  );
}

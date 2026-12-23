import { AR } from "@/lib/strings.ar";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-12 text-center">
      <p className="text-sm font-medium text-muted-foreground">
        {AR.notFound.code}
      </p>
      <h1 className="text-2xl font-semibold">{AR.notFound.heading}</h1>
      <p className="text-sm text-muted-foreground">{AR.notFound.description}</p>
    </main>
  );
}

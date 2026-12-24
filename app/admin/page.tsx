import { SignOutButton } from "@/components/sign-out-button";
import { requireAdmin } from "@/lib/auth";
import { AR } from "@/lib/strings.ar";
import { ResetLinkCard } from "./reset-link-card";

export const instant = false;

export default async function AdminPage() {
  const admin = await requireAdmin("/admin");

  return (
    <main className="flex-1">
      <div className="mx-auto w-full max-w-lg space-y-6 px-4 py-8">
        <header className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">{AR.admin.heading}</h1>
            <p className="text-sm text-muted-foreground">{admin.fullName}</p>
          </div>
          <SignOutButton />
        </header>

        <ResetLinkCard />
      </div>
    </main>
  );
}

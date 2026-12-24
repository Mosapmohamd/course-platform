import Link from "next/link";
import { SignOutButton } from "@/components/sign-out-button";
import { getOptionalUser } from "@/lib/auth";
import { AR } from "@/lib/strings.ar";

export const instant = false;

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getOptionalUser();

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b bg-background">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/admin"
              className="text-lg font-semibold tracking-tight hover:underline"
            >
              {AR.admin.heading}
            </Link>
            {user && user.role === "admin" && (
              <span className="truncate text-sm text-muted-foreground">
                {user.fullName}
              </span>
            )}
          </div>
          {user && user.role === "admin" && <SignOutButton />}
        </div>
      </header>
      <main className="flex-1">
        <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6">
          {children}
        </div>
      </main>
    </div>
  );
}

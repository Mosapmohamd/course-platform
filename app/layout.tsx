import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "@fontsource-variable/alexandria";
import type { Metadata, Viewport } from "next";
import { ReloadOnRestore } from "@/components/reload-on-restore";
import { getSiteUrl } from "@/lib/site-url";
import { AR } from "@/lib/strings.ar";
import "./globals.css";

const siteUrl = getSiteUrl();

// The preview of a shared link is the same for every page: a join link must not
// say which course, cohort or code it is for.
export const metadata: Metadata = {
  // Read at build time; makes the preview image's address absolute.
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: { default: AR.app.brand, template: `%s | ${AR.app.brand}` },
  description: AR.app.description,
  openGraph: { type: "website", siteName: AR.app.brand, title: AR.app.brand, description: AR.app.description },
};

export const viewport: Viewport = { colorScheme: "only light" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ar" dir="rtl" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-background font-sans text-foreground">
        <ReloadOnRestore />
        {children}
      </body>
    </html>
  );
}

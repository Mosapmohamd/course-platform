import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "@fontsource-variable/alexandria";
import type { Metadata } from "next";
import { ReloadOnRestore } from "@/components/reload-on-restore";
import { AR } from "@/lib/strings.ar";
import "./globals.css";

export const metadata: Metadata = {
  title: AR.app.title,
};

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

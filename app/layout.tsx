import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "منصة الكورسات",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ar" dir="rtl" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}

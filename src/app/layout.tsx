import type { Metadata, Viewport } from "next";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/source-sans-3/wght.css";
import "@fontsource-variable/caveat/wght.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bongo",
  description: "Turn your notes into short daily study sessions, from now until exam day.",
  appleWebApp: { capable: true, title: "Bongo", statusBarStyle: "default" },
  icons: { icon: "/api/icon?v=2&size=192", apple: "/api/icon?v=2&size=180" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f5f0" },
    { media: "(prefers-color-scheme: dark)", color: "#131823" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}

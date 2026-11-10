import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque/standard.css";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bongo",
  description: "Turn your notes into short voice study sessions. Explain it out loud, Bongo fills the gaps.",
  appleWebApp: { capable: true, title: "Bongo", statusBarStyle: "default" },
  icons: { icon: "/api/icon?size=192", apple: "/api/icon?size=180" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f0ff" },
    { media: "(prefers-color-scheme: dark)", color: "#160a33" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}

import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bongo",
    short_name: "Bongo",
    description: "Short voice study sessions built from your own notes.",
    start_url: "/home",
    display: "standalone",
    background_color: "#f3f0ff",
    theme_color: "#ff6b1a",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

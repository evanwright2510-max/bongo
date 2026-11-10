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
      { src: "/api/icon?size=192", sizes: "192x192", type: "image/png" },
      { src: "/api/icon?size=512", sizes: "512x512", type: "image/png" },
      { src: "/api/icon?size=512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

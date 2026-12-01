import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bongo",
    short_name: "Bongo",
    description: "Short voice study sessions built from your own notes.",
    start_url: "/home",
    display: "standalone",
    background_color: "#f6f5f0",
    theme_color: "#f6f5f0",
    icons: [
      { src: "/api/icon?v=2&size=192", sizes: "192x192", type: "image/png" },
      { src: "/api/icon?v=2&size=512", sizes: "512x512", type: "image/png" },
      { src: "/api/icon?v=2&size=512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

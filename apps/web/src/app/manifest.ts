import type { MetadataRoute } from "next";

// Web app manifest: the name, colours and icons a browser uses when the site is added
// to a home screen. Lighthouse and search engines also read it.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Alarsio",
    short_name: "Alarsio",
    description: "Offline-first site records for construction contractors in India.",
    lang: "en-IN",
    // The Home Screen icon opens the dashboard; a signed-out person is sent to sign in.
    start_url: "/overview",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    categories: ["business", "productivity"],
    background_color: "#e7e2d8",
    theme_color: "#241a12",
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512", sizes: "512x512", type: "image/png", purpose: "maskable" }
    ]
  };
}

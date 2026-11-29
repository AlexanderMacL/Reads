import type { MetadataRoute } from "next";

// Lets students "Add to Home Screen" on phones and tablets so Reads opens like an app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Reads: school reading club",
    short_name: "Reads",
    start_url: "/",
    display: "standalone",
    background_color: "#fdf8f1",
    theme_color: "#e2622b",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}

import type { MetadataRoute } from "next";

/**
 * #241 lot 3: web app manifest. Needed for web push on iPhone, where push
 * only works once the site is added to the home screen.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "All-Aboard",
    short_name: "All-Aboard",
    description: "Entraide et mentorat entre apprenants",
    start_url: "/messages",
    scope: "/",
    display: "standalone",
    background_color: "#06080d",
    theme_color: "#06080d",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}

import type { MetadataRoute } from "next";
import { AR } from "@/lib/strings.ar";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: AR.app.brand,
    short_name: AR.app.brand,
    description: AR.app.description,
    start_url: "/",
    display: "standalone",
    lang: "ar",
    dir: "rtl",
    // --primary and --background, which a manifest cannot read from the stylesheet.
    theme_color: "#07565f",
    background_color: "#ffffff",
    icons: [192, 512].map((size) => ({ src: `/icons/icon-${size}.png`, sizes: `${size}x${size}`, type: "image/png" })),
  };
}

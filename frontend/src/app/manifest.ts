import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NutriLens AI",
    short_name: "NutriLens",
    description: "Snap. Understand. Eat Better.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#FFF7E6",
    theme_color: "#245C3B",
    icons: [192, 512].map((n) => ({
      src: "/nori-" + n + ".png",
      sizes: n + "x" + n,
      type: "image/png",
    })),
  };
}

import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Touchline — Grassroots Team, Lineups & Kitty Hub",
    short_name: "Touchline",
    description:
      "Multi-format 11s, 7s & 5s football team management: interactive lineups, unified team pot, match fees, season subs, fines, league tables & stats.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#090d16",
    theme_color: "#059669",
    orientation: "portrait",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}

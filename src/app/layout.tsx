import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Touchline — Grassroots Team, Lineups & Kitty Hub",
  description:
    "Manage 11-a-side, 7-a-side & 5-a-side teams: visual pitch lineups, WhatsApp graphics, unified team pot, match fees, season subs, fine dumping, league tables & stats.",
};

export const viewport: Viewport = {
  themeColor: "#059669",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-950 text-slate-100">
        {children}
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/pixelify-sans";
import "./globals.css";
import { Shell } from "@/components/Shell";
export const metadata: Metadata = {
  title: "NutriLens AI · Snap. Understand. Eat Better.",
  description:
    "Review meals, inspect produce and build a food diary with Nori.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";

export const metadata: Metadata = {
  title: "NutriLens AI — Smart Food Quality & Nutrition Inspector",
  description:
    "Next-generation two-stage computer vision platform for food freshness inspection, Grad-CAM activation heatmaps, and personalized demographic health risk analysis.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased bg-slate-950 text-slate-100 selection:bg-emerald-500 selection:text-white min-h-screen flex flex-col">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}

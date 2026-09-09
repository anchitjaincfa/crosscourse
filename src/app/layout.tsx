import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Crosscourse",
  description:
    "The rights-and-royalty operating system for localized course editions — decide what can legally be made, what is worth making, and pay everyone correctly.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

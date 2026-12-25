import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KalNahi — Not Tomorrow | Finish Pending Work Safely",
  description:
    "Upload a bill, speak in Hinglish or 10 Indian languages, or type what's stuck. KalNahi decodes paperwork, dispatches replies, guards live calls against OTP traps, and adapts automatically.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] antialiased">
        {children}
      </body>
    </html>
  );
}

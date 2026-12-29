import type { Metadata, Viewport } from "next";
import { ASK_EARLY } from "@/lib/early";
import "./globals.css";

const TITLE = "KalNahi: not tomorrow, today";
const DESCRIPTION =
  "Type it, say it or drop the bill. KalNahi reads the paperwork, writes the message and practises the call with you in 10 Indian languages. It never gives out your OTP.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "KalNahi",
  openGraph: { title: TITLE, description: DESCRIPTION, siteName: "KalNahi", type: "website", locale: "en_IN" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export const viewport: Viewport = {
  themeColor: "#ffd21e",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <head>
        <script type="module" async dangerouslySetInnerHTML={{ __html: ASK_EARLY }} />
        <link rel="preload" href="/fonts/anek-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body>{children}</body>
    </html>
  );
}

import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./globals.css";

const title = "SpecBuilder | AI-assisted BRD workspace";
const description =
  "Turn source documents and code into traceable, review-ready BRDs with AI-guided stakeholder Q&A, automated quality checks, and mandatory human sign-off.";
const metadataBase = new URL(
  process.env.RENDER_EXTERNAL_URL ?? "http://localhost:3000",
);

export const metadata: Metadata = {
  metadataBase,
  title,
  description,
  openGraph: {
    title,
    description,
    type: "website",
    siteName: "SpecBuilder",
    images: [
      {
        url: "/specbuilder-social-preview.png",
        width: 1200,
        height: 630,
        alt: "SpecBuilder AI-assisted BRD workflow",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: ["/specbuilder-social-preview.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

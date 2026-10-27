import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";

import "./bbva-tokens.css";
import "./globals.css";
import "./bbva-theme.css";
import "./demo-access.css";

const title = "SpecBuilder | AI-assisted BRD workspace";
const description =
  "Turn source documents and code into traceable, review-ready BRDs with AI-guided stakeholder Q&A, automated quality checks, and mandatory human sign-off.";

async function requestMetadataBase(): Promise<URL> {
  if (process.env.RENDER_EXTERNAL_URL) {
    return new URL(process.env.RENDER_EXTERNAL_URL);
  }
  const requestHeaders = await headers();
  const host = (
    requestHeaders.get("x-forwarded-host") ??
    requestHeaders.get("host") ??
    "localhost:3000"
  )
    .split(",")[0]
    ?.trim();
  const forwardedProtocol = requestHeaders
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();
  const protocol =
    forwardedProtocol === "http" || forwardedProtocol === "https"
      ? forwardedProtocol
      : host?.startsWith("localhost") || host?.startsWith("127.0.0.1")
        ? "http"
        : "https";
  return new URL(`${protocol}://${host ?? "localhost:3000"}`);
}

export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: await requestMetadataBase(),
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
}

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

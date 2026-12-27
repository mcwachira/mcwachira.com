import type { Metadata } from "next";
import { Suspense } from "react";
import { ThemeProvider } from "@/components/theme-provider";
import AnalyticsConsent from "@/components/analytics-consent";
import {
  Archivo,
  Space_Grotesk,
  JetBrains_Mono,
} from "next/font/google";

import "./globals.css";

const archivo = Archivo({
  subsets: ["latin"],
  variable: "--font-archivo",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://www.mcwachira.com"),
  title: {
    default: "Charles Wachira | Software Engineer & Technical Lead",
    template: "%s | Charles Wachira",
  },
  description:
    "Charles Wachira is a software engineer and technical lead based in Nairobi, Kenya, specializing in full-stack software, Zoho CRM, business automation and API integrations.",
  alternates: {
    canonical: "https://www.mcwachira.com/",
  },
  openGraph: {
    title: "Charles Wachira | Software Engineer & Technical Lead",
    description:
      "Charles Wachira is a software engineer and technical lead based in Nairobi, Kenya, specializing in full-stack software, Zoho CRM, business automation and API integrations.",
    type: "profile",
    url: "https://www.mcwachira.com/",
    siteName: "Charles Wachira",
    locale: "en_KE",
  },
  twitter: {
    card: "summary_large_image",
    title: "Charles Wachira | Software Engineer & Technical Lead",
    description:
      "Charles Wachira is a software engineer and technical lead based in Nairobi, Kenya, specializing in full-stack software, Zoho CRM, business automation and API integrations.",
  },
};

export default function RootLayout({
                                      children,
                                    }: Readonly<{
  children: React.ReactNode;
}>) {
  return (
      <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body
          className={`${archivo.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}
      >
      <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
      >
          {children}
      </ThemeProvider>
      <Suspense fallback={null}>
        <AnalyticsConsent />
      </Suspense>
      </body>
      </html>
  );
}

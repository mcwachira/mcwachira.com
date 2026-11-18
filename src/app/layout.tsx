import type { Metadata } from "next";
import { ThemeProvider } from "@/components/theme-provider";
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
  metadataBase: new URL("https://mcwachira.com"),
  title: {
    default: "Charles Wachira | Software Engineer & Automation Specialist",
    template: "%s | Charles Wachira",
  },
  description:
    "Software engineer, full-stack developer and automation specialist with 7+ years building applications, backend systems, CRM architecture and integrations.",
  alternates: {
    canonical: "https://mcwachira.com/",
  },
  openGraph: {
    title: "Charles Wachira | Software Engineer & Automation Specialist",
    description:
      "Software engineer, full-stack developer and automation specialist with 7+ years building applications, backend systems, CRM architecture and integrations.",
    type: "profile",
    url: "https://mcwachira.com/",
    siteName: "Charles Wachira",
    locale: "en_KE",
  },
  twitter: {
    card: "summary_large_image",
    title: "Charles Wachira | Software Engineer & Automation Specialist",
    description:
      "Software engineer, full-stack developer and automation specialist with 7+ years building applications, backend systems, CRM architecture and integrations.",
  },
  robots: {
    index: true,
    follow: true,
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
      </body>
      </html>
  );
}

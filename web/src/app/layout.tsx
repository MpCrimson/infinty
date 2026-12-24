import type { Metadata } from "next";
import { Inter, IBM_Plex_Mono, Lora } from "next/font/google";
import "./globals.css";
import { WalletProvider } from "@/components/WalletContext";
import { AppShell } from "@/components/AppShell";

const lora = Lora({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-lora",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Refract — Programmable Payment Routing on Stellar Protocol 30",
  description:
    "One Stellar Protocol 30 smart contract. Unlimited memo-less CAP-84 W-addresses that automatically split or waterfall incoming payments on-chain.",
  other: {
    "page-type": "software",
    "site-kind": "software",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-type="software"
      className={`${lora.variable} ${inter.variable} ${mono.variable} scroll-smooth`}
    >
      <body className="min-h-screen bg-black font-sans text-white antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-stellar-gold focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-black"
        >
          Skip to content
        </a>
        <WalletProvider>
          <AppShell>{children}</AppShell>
        </WalletProvider>
      </body>
    </html>
  );
}

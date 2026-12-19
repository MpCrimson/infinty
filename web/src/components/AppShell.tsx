"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Menu,
  X,
  Copy,
  LogOut,
  Check,
  ExternalLink,
  KeyRound,
  Wallet,
  ArrowUpRight,
} from "lucide-react";
import { useWallet } from "./WalletContext";
import { MonochromeAuroraBackground } from "./AmbientBackdrop";
import { CONTRACT_ID, stellarExpertContractUrl } from "@/lib/stellar";

export function shortAddr(addr: string) {
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 4)}...${addr.slice(-4)}`;
}

export function safeCopyText(text: string) {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
  }
}

const TOP_NAV = [
  { href: "/", label: "Home" },
  { href: "/create", label: "Create" },
  { href: "/splits", label: "My Splits" },
  { href: "/docs", label: "Docs" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    address,
    mode,
    connecting,
    connectingLabel,
    error,
    modalOpen,
    openWalletModal,
    closeWalletModal,
    clearError,
    connectFreighter,
    connectDemoWallet,
    disconnect,
    testnetMode,
    toggleTestnetMode,
  } = useWallet();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const isLanding = pathname === "/";

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    if (href === "/docs") {
      return (
        pathname === "/docs" ||
        pathname?.startsWith("/docs/") ||
        pathname === "/proof" ||
        pathname?.startsWith("/proof/")
      );
    }
    if (href.startsWith("/pay/")) return pathname === href;
    return pathname === href || pathname?.startsWith(`${href}/`);
  };

  return (
    <div className="relative min-h-screen bg-transparent text-white">
      {/* Unified Whitish-Black Monochrome Aurora Backdrop across Landing & all App pages */}
      <MonochromeAuroraBackground />

      {/* Transparent Top Header — sits over Hero & Aurora, scrolls naturally with page */}
      <header className="absolute inset-x-0 top-0 z-40 bg-transparent">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Left: Lora Wordmark + Quiet Contract Link */}
          <div className="flex items-center gap-4">
            <Link
              href="/"
              prefetch={false}
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2.5 text-white transition-opacity duration-150 hover:opacity-85"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-black">
                <LogoMark />
              </span>
              <span className="font-serif text-xl font-normal tracking-[-0.02em] text-white">
                MuxRoute
              </span>
            </Link>

            <div className="hidden items-center gap-2 sm:inline-flex">
              <button
                type="button"
                onClick={toggleTestnetMode}
                aria-pressed={testnetMode}
                className={`rounded-lg border px-2.5 py-1 font-mono text-xs transition-colors duration-150 ${
                  testnetMode
                    ? "border-white bg-white font-medium text-black hover:bg-white/90"
                    : "border-white/15 bg-black/30 text-secondary backdrop-blur-sm hover:border-white/35 hover:text-white"
                }`}
              >
                {testnetMode ? "Testnet: On" : "Testnet"}
              </button>

              {testnetMode && CONTRACT_ID && (
                <a
                  href={stellarExpertContractUrl(CONTRACT_ID)}
                  target="_blank"
                  rel="noreferrer"
                  title={`Stellar Testnet Protocol 30 Contract: ${CONTRACT_ID}`}
                  className="hidden items-center gap-2 rounded-lg border border-white/[0.12] bg-black/30 px-2.5 py-1 font-mono text-xs text-secondary backdrop-blur-sm transition-colors duration-150 hover:border-white/25 hover:text-white xl:inline-flex"
                >
                  <span>{shortAddr(CONTRACT_ID)}</span>
                  <ExternalLink
                    strokeWidth={1.5}
                    className="h-3.5 w-3.5 text-muted"
                  />
                </a>
              )}
            </div>
          </div>

          {/* Center: Sentence-Case Nav Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 md:flex"
          >
            {TOP_NAV.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  className={`relative px-3.5 py-2 text-sm transition-colors duration-150 ${
                    active
                      ? "font-medium text-white"
                      : "text-secondary hover:text-white"
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute bottom-0 left-3.5 right-3.5 h-[2px] bg-white" />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Right: Wallet Controls + Primary Action */}
          <div className="flex items-center gap-2">
            {address ? (
              <div className="hidden items-center gap-2 rounded-lg border border-white/15 bg-black/35 px-3 py-1.5 backdrop-blur-sm sm:flex">
                <span className="font-mono text-xs font-medium text-white">
                  {shortAddr(address)}
                </span>
                <span className="font-mono text-xs text-muted">
                  {mode === "demo" ? "Demo" : "Wallet"}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    safeCopyText(address);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  aria-label="Copy wallet address"
                  className="rounded-md p-1 text-secondary transition-colors duration-150 hover:bg-white/[0.06] hover:text-white"
                >
                  {copied ? (
                    <Check strokeWidth={1.5} className="h-4 w-4 text-verified" />
                  ) : (
                    <Copy strokeWidth={1.5} className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={disconnect}
                  aria-label="Disconnect wallet"
                  className="rounded-md p-1 text-secondary transition-colors duration-150 hover:bg-white/[0.06] hover:text-stellar-alert"
                >
                  <LogOut strokeWidth={1.5} className="h-4 w-4" />
                </button>
              </div>
            ) : isLanding ? (
              <Link
                href="/create"
                prefetch={false}
                className="craft-btn hidden h-10 items-center gap-2.5 rounded-full bg-white pl-5 pr-1.5 text-sm font-medium text-black hover:bg-white/90 sm:inline-flex"
              >
                <span>Create</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black text-white">
                  <ArrowUpRight strokeWidth={1.5} className="h-4 w-4" />
                </span>
              </Link>
            ) : (
              <button
                type="button"
                disabled={connecting}
                onClick={openWalletModal}
                className="craft-btn hidden h-10 items-center gap-2.5 rounded-full bg-white pl-5 pr-1.5 text-sm font-medium text-black hover:bg-white/90 disabled:opacity-50 sm:inline-flex"
              >
                <span>{connecting ? "Connecting" : "Connect wallet"}</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black text-white">
                  <Wallet strokeWidth={1.5} className="h-4 w-4" />
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? "Close navigation" : "Open menu"}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-surface text-white md:hidden"
            >
              {mobileOpen ? (
                <X strokeWidth={1.5} className="h-4 w-4" />
              ) : (
                <Menu strokeWidth={1.5} className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Menu */}
        {mobileOpen && (
          <div className="border-t border-white/[0.08] bg-black/95 px-4 py-4 backdrop-blur-md md:hidden">
            <nav className="space-y-1">
              {TOP_NAV.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    onClick={() => setMobileOpen(false)}
                    className={`block rounded-lg px-3 py-2.5 text-sm transition-colors duration-150 ${
                      active
                        ? "bg-surface font-medium text-white"
                        : "text-secondary hover:bg-surface/60 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="mt-4 space-y-3 border-t border-white/[0.08] pt-4">
              <button
                type="button"
                onClick={toggleTestnetMode}
                aria-pressed={testnetMode}
                className={`flex h-10 w-full items-center justify-center rounded-lg border font-mono text-xs transition-colors duration-150 ${
                  testnetMode
                    ? "border-white bg-white font-medium text-black"
                    : "border-white/15 bg-surface text-secondary"
                }`}
              >
                {testnetMode ? "Testnet: On (tap to exit)" : "View Testnet mode"}
              </button>
              {address ? (
                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-surface px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-medium text-white">
                      {shortAddr(address)}
                    </span>
                    <span className="font-mono text-xs text-muted">
                      {mode === "demo" ? "Demo" : "Wallet"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        safeCopyText(address);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1500);
                      }}
                      className="rounded-lg border border-white/10 bg-elevated px-2.5 py-1 text-xs text-white"
                    >
                      {copied ? "Copied" : "Copy"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        disconnect();
                        setMobileOpen(false);
                      }}
                      className="rounded-lg border border-white/10 bg-elevated px-2.5 py-1 text-xs text-stellar-alert"
                    >
                      Disconnect
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={connecting}
                  onClick={() => {
                    setMobileOpen(false);
                    openWalletModal();
                  }}
                  className="craft-btn flex h-11 w-full items-center justify-center rounded-full bg-white text-sm font-medium text-black hover:bg-white/90 disabled:opacity-50"
                >
                  {connecting ? "Connecting" : "Connect wallet"}
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      {isLanding ? (
        <main id="main-content" className="relative z-10">
          {children}
        </main>
      ) : (
        <main
          id="main-content"
          className="relative z-10 min-h-screen bg-transparent pt-16"
        >
          <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
            {children}
          </div>
        </main>
      )}

      {/* Wallet Chooser Modal (Nested Radius: rounded-2xl outer, rounded-xl options) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
            onClick={closeWalletModal}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Connect wallet"
            className="relative z-10 w-full max-w-sm rounded-2xl border border-white/10 bg-surface p-6 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-normal tracking-[-0.02em] text-white">
                Connect a Testnet wallet
              </h2>
              <button
                type="button"
                onClick={closeWalletModal}
                disabled={connecting}
                className="rounded-lg p-1.5 text-secondary transition-colors hover:bg-white/[0.06] hover:text-white"
                aria-label="Close modal"
              >
                <X strokeWidth={1.5} className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-secondary">
              Choose how to sign transactions on Stellar Protocol 30 Testnet
            </p>

            <div className="mt-5 space-y-3">
              <button
                type="button"
                disabled={connecting}
                onClick={connectDemoWallet}
                className="craft-btn flex w-full items-start gap-3 rounded-xl border border-white/20 bg-elevated p-4 text-left hover:border-white/45 disabled:opacity-50"
              >
                <KeyRound
                  strokeWidth={1.5}
                  className="mt-0.5 h-4 w-4 shrink-0 text-white"
                />
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium text-white">
                    <span>1-Click Testnet Demo Wallet</span>
                    <span className="font-mono text-xs text-secondary">
                      Recommended
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-secondary">
                    Auto-creates and funds a Testnet keypair via Friendbot. No
                    extension needed.
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={connecting}
                onClick={connectFreighter}
                className="craft-btn flex w-full items-start gap-3 rounded-xl border border-white/[0.08] bg-paper p-4 text-left hover:border-white/25 disabled:opacity-50"
              >
                <Wallet
                  strokeWidth={1.5}
                  className="mt-0.5 h-4 w-4 shrink-0 text-secondary"
                />
                <div>
                  <div className="text-sm font-medium text-white">
                    Freighter / Varial Wallet
                  </div>
                  <p className="mt-1 text-xs text-secondary">
                    Connect your browser extension on Stellar Testnet
                  </p>
                </div>
              </button>
            </div>

            {connectingLabel && (
              <div className="mt-4 rounded-lg border border-white/[0.08] bg-paper px-3 py-2 text-xs text-secondary">
                {connectingLabel}
              </div>
            )}

            {error && (
              <div className="mt-4 rounded-lg border border-stellar-alert/35 bg-stellar-alert/10 px-3 py-2 text-xs text-red-200">
                {error}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom-Right Error Toast */}
      {error && !modalOpen && (
        <div
          role="alert"
          className="fixed bottom-5 right-5 z-50 flex max-w-sm items-start gap-3 rounded-xl border border-stellar-alert/35 bg-surface px-4 py-3 text-xs text-red-200 shadow-xl"
        >
          <span className="flex-1">{error}</span>
          <button
            type="button"
            onClick={clearError}
            aria-label="Dismiss error"
            className="text-red-300 transition-colors hover:text-white"
          >
            <X strokeWidth={1.5} className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

function LogoMark() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 7h6l4 10h6" />
      <path d="M4 17h6l4-10h6" />
      <path d="M18 5l2 2-2 2" />
      <path d="M18 15l2 2-2 2" />
    </svg>
  );
}

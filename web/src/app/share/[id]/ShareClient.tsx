"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, ArrowUpRight, Code2, Wallet } from "lucide-react";
import { safeCopyText } from "@/components/AppShell";
import {
  BASE_PATH,
  ParsedRoute,
  assetCodeForToken,
  fetchRoute,
  isValidTxHash,
  loadLocalRouteMeta,
  payRouteHref,
  stellarExpertTxUrl,
} from "@/lib/stellar";

export default function ShareClient() {
  const params = useParams();
  const searchParams = useSearchParams();
  const rawId = params?.id ?? searchParams?.get("id") ?? "";
  const muxId = Number(rawId);
  const rawTx = searchParams?.get("tx") || "";
  const createdTx = isValidTxHash(rawTx) ? rawTx.trim() : "";

  const [route, setRoute] = useState<ParsedRoute | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showEmbed, setShowEmbed] = useState(false);

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://muxroute.app";
  const payUrl = `${origin}${BASE_PATH}${payRouteHref(muxId)}`;
  const embedCode = `<a href="${payUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:10px 20px;background:#0F0F0F;color:#FFFFFF;border-radius:9999px;font-family:Inter,sans-serif;font-size:14px;text-decoration:none;">Pay with MuxRoute</a>`;

  const meta =
    Number.isInteger(muxId) && muxId > 0 ? loadLocalRouteMeta(muxId) : null;

  useEffect(() => {
    let cancelled = false;
    if (!Number.isInteger(muxId) || muxId <= 0) {
      setRoute(null);
      setLoadError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setRoute(null);
    setLoadError(null);
    fetchRoute(muxId)
      .then((r) => {
        if (!cancelled) setRoute(r);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Failed to load route from RPC"
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [muxId]);

  const copy = (key: string, text: string) => {
    safeCopyText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-white/[0.09] bg-surface p-10 text-center text-sm text-secondary">
        Loading route #{muxId} from Stellar Testnet
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-stellar-alert/35 bg-stellar-alert/10 p-8 text-center">
        <div className="font-mono text-xs text-red-300">RPC error</div>
        <h1 className="mt-2 font-serif text-xl font-normal text-white">
          Could not load route #{muxId}
        </h1>
        <p className="mt-1.5 text-xs text-red-200">{loadError}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="craft-btn mt-5 h-10 rounded-full bg-white px-5 text-xs font-medium text-black"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!route) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-white/[0.09] bg-surface p-8 text-center">
        <div className="font-mono text-xs text-muted">404 · On-chain</div>
        <h1 className="mt-2 font-serif text-2xl font-normal text-white">
          Route #{muxId} not found
        </h1>
        <p className="mt-1.5 text-sm text-secondary">
          No split or waterfall exists for ID #{muxId} on this contract yet
        </p>
        <div className="mt-6 flex justify-center gap-2.5">
          <Link
            href="/splits"
            prefetch={false}
            className="craft-btn inline-flex h-10 items-center rounded-full border border-white/15 bg-paper px-4 text-xs font-medium text-white hover:border-white/35"
          >
            View live splits
          </Link>
          <Link
            href="/create"
            prefetch={false}
            className="craft-btn inline-flex h-10 items-center rounded-full bg-white px-4 text-xs font-medium text-black"
          >
            Create a split
          </Link>
        </div>
      </div>
    );
  }

  const assetCode = assetCodeForToken(route.token);

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs text-verified">
            <Check strokeWidth={1.5} className="h-4 w-4" />
            <span>Live and immutable on Stellar Protocol 30</span>
          </div>
          <h1 className="mt-2 font-serif text-4xl font-normal tracking-[-0.03em] text-white">
            {meta?.title || `${route.kind.type} #${route.id}`}
          </h1>
          <p className="mt-1.5 text-sm text-secondary">
            Share this checkout link or memo-less{" "}
            <span className="font-mono text-white">W...</span> address to route{" "}
            {assetCode} automatically
          </p>
        </div>
        <Link
          href={payRouteHref(route.id)}
          prefetch={false}
          className="craft-btn inline-flex h-10 items-center gap-2.5 rounded-full bg-white pl-5 pr-1.5 text-xs font-medium text-black hover:bg-white/90"
        >
          <span>Open checkout</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black text-white">
            <ArrowUpRight strokeWidth={1.5} className="h-4 w-4" />
          </span>
        </Link>
      </div>

      {/* Balanced 2-Column Share Kit */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="space-y-6 rounded-2xl border border-white/[0.09] bg-surface p-6 lg:col-span-7">
          <div>
            <label className="block text-xs font-medium text-secondary">
              Hosted checkout link
            </label>
            <div className="mt-2 flex items-center gap-2">
              <div className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-lg border border-white/10 bg-paper px-3.5 py-2.5 font-mono text-xs text-white">
                {payUrl}
              </div>
              <button
                type="button"
                onClick={() => copy("link", payUrl)}
                className="craft-btn inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-white px-4 text-xs font-medium text-black hover:bg-white/90"
              >
                {copiedKey === "link" ? (
                  <>
                    <Check strokeWidth={1.5} className="h-4 w-4" /> Copied
                  </>
                ) : (
                  <>
                    <Copy strokeWidth={1.5} className="h-4 w-4" /> Copy link
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="border-t border-white/[0.08] pt-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-white">
                <Wallet strokeWidth={1.5} className="h-4 w-4 text-secondary" />
                <span>Direct W-address</span>
                <span className="font-mono text-xs text-muted">
                  No memo needed
                </span>
              </div>
              <button
                type="button"
                onClick={() => copy("waddr", route.wAddress)}
                className="craft-btn inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-paper px-3 text-xs font-medium text-white hover:border-white/25"
              >
                {copiedKey === "waddr" ? (
                  <>
                    <Check strokeWidth={1.5} className="h-4 w-4 text-verified" />{" "}
                    Copied
                  </>
                ) : (
                  <>
                    <Copy strokeWidth={1.5} className="h-4 w-4 text-secondary" />{" "}
                    Copy
                  </>
                )}
              </button>
            </div>
            <div className="mt-2.5 break-all rounded-lg border border-white/10 bg-paper px-3.5 py-2.5 font-mono text-xs leading-relaxed text-white">
              {route.wAddress}
            </div>
          </div>

          <div className="border-t border-white/[0.08] pt-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Code2 strokeWidth={1.5} className="h-4 w-4 text-secondary" />
                <div>
                  <div className="text-sm font-medium text-white">
                    Embed pay button
                  </div>
                  <p className="text-xs text-secondary">
                    Opens hosted checkout in a top-level tab
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowEmbed(!showEmbed)}
                className="craft-btn h-8 rounded-lg border border-white/10 bg-paper px-3 text-xs font-medium text-white hover:border-white/25"
              >
                {showEmbed ? "Hide code" : "Get code"}
              </button>
            </div>
            {showEmbed && (
              <div className="mt-3 rounded-xl border border-white/10 bg-paper p-3.5">
                <code className="block overflow-x-auto whitespace-nowrap font-mono text-xs text-secondary">
                  {embedCode}
                </code>
                <button
                  type="button"
                  onClick={() => copy("embed", embedCode)}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-white transition-colors hover:text-white/75"
                >
                  {copiedKey === "embed" ? "Copied" : "Copy snippet"}
                </button>
              </div>
            )}
          </div>

          {createdTx && (
            <div className="border-t border-white/[0.08] pt-4 text-xs">
              <a
                href={stellarExpertTxUrl(createdTx)}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-secondary transition-colors hover:text-white"
              >
                View creation transaction on Stellar Expert ↗
              </a>
            </div>
          )}
        </div>

        <aside className="flex flex-col items-center rounded-2xl border border-white/[0.09] bg-surface p-6 text-center lg:col-span-5">
          <span className="text-xs font-medium text-secondary">
            Scan to pay ({assetCode})
          </span>
          <div className="mt-4 rounded-xl bg-white p-4">
            <QRCodeSVG value={route.wAddress} size={184} />
          </div>
          <p className="mt-4 text-xs text-secondary">
            Works with any Protocol 30 Stellar wallet with zero memo
          </p>
        </aside>
      </div>
    </div>
  );
}

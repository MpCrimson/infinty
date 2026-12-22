"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  Plus,
  RefreshCw,
} from "lucide-react";
import { useWallet } from "@/components/WalletContext";
import { safeCopyText, shortAddr } from "@/components/AppShell";
import {
  ASSET_OPTIONS,
  CONTRACT_ID,
  IS_STATIC_EXPORT,
  OnChainPayoutEvent,
  ParsedRoute,
  XLM_SAC_ID,
  assetCodeForToken,
  claimFallbackOnChain,
  fetchClaimable,
  fetchRecentPayouts,
  fetchRoute,
  fetchRouteCount,
  fromStroops,
  loadLocalRouteMeta,
  payRouteHref,
  refundStrayOnChain,
  shareRouteHref,
  stellarExpertContractUrl,
  stellarExpertTxUrl,
} from "@/lib/stellar";

export default function MySplitsPage() {
  const { address, openWalletModal, signXdr } = useWallet();

  const [routes, setRoutes] = useState<ParsedRoute[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [oldestCheckedId, setOldestCheckedId] = useState(1);
  const [payouts, setPayouts] = useState<OnChainPayoutEvent[]>([]);
  const [scope, setScope] = useState<"all" | "mine">("all");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [claimables, setClaimables] = useState<
    { code: string; token: string; amount: bigint }[]
  >([]);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [claimTx, setClaimTx] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);

  // Stray-payment recovery (dedicated inline error right beside the Refund button!)
  const [strayTxHash, setStrayTxHash] = useState("");
  const [strayMuxId, setStrayMuxId] = useState("999");
  const [strayToken, setStrayToken] = useState<string>(XLM_SAC_ID);
  const [refundingStray, setRefundingStray] = useState(false);
  const [strayRefundTx, setStrayRefundTx] = useState<string | null>(null);
  const [strayError, setStrayError] = useState<string | null>(null);

  const PAGE_SIZE = 20;

  const loadAll = async (isCancelled?: () => boolean) => {
    if (!isCancelled?.()) {
      setLoading(true);
      setLoadError(null);
    }
    try {
      const [count, recent] = await Promise.all([
        fetchRouteCount(),
        fetchRecentPayouts(15).catch(() => [] as OnChainPayoutEvent[]),
      ]);
      if (isCancelled?.()) return;
      setTotalCount(count);
      const ids = Array.from(
        { length: Math.min(count, PAGE_SIZE) },
        (_, i) => count - i
      );
      const loaded = await Promise.all(ids.map((id) => fetchRoute(id)));
      if (isCancelled?.()) return;
      setRoutes(loaded.filter((r): r is ParsedRoute => r !== null));
      setOldestCheckedId(ids.length > 0 ? ids[ids.length - 1] : 1);
      setPayouts(recent);

      if (address) {
        const balances = await Promise.all(
          ASSET_OPTIONS.map(async (a) => ({
            code: a.code,
            token: a.sacId,
            amount: await fetchClaimable(address, a.sacId),
          }))
        );
        if (isCancelled?.()) return;
        setClaimables(balances.filter((b) => b.amount > 0n));
      } else {
        setClaimables([]);
      }
    } catch (err) {
      if (!isCancelled?.()) {
        setLoadError(
          err instanceof Error ? err.message : "Failed to query Stellar RPC."
        );
      }
    } finally {
      if (!isCancelled?.()) setLoading(false);
    }
  };

  const loadMoreRoutes = async () => {
    if (loadingMore || oldestCheckedId <= 1) return;
    setLoadingMore(true);
    try {
      const nextStart = oldestCheckedId - 1;
      const countToFetch = Math.min(nextStart, PAGE_SIZE);
      const ids = Array.from({ length: countToFetch }, (_, i) => nextStart - i);
      const more = await Promise.all(ids.map((id) => fetchRoute(id)));
      const validMore = more.filter((r): r is ParsedRoute => r !== null);
      setRoutes((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...validMore.filter((r) => !seen.has(r.id))];
      });
      setOldestCheckedId(ids[ids.length - 1] ?? 1);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Failed to load more routes."
      );
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    loadAll(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [address]);

  const myRoutes = address ? routes.filter((r) => r.owner === address) : [];
  const visibleRoutes = scope === "mine" ? myRoutes : routes;
  const volumeByAsset = visibleRoutes.reduce<Map<string, bigint>>((map, r) => {
    const code = assetCodeForToken(r.token);
    map.set(code, (map.get(code) ?? 0n) + r.totalRouted);
    return map;
  }, new Map());
  const volumeEntries = Array.from(volumeByAsset.entries()).filter(
    ([, amt]) => amt > 0n
  );

  const isStrayHashValid = /^[0-9a-f]{64}$/i.test(strayTxHash.trim());
  const isStrayMuxValid = (() => {
    const clean = strayMuxId.trim();
    if (!/^\d+$/.test(clean)) return false;
    try {
      const v = BigInt(clean);
      return v >= 0n && v <= 0xffffffffffffffffn;
    } catch {
      return false;
    }
  })();

  const handleClaim = async (token: string) => {
    if (!address) return;
    setClaiming(token);
    setClaimError(null);
    setClaimTx(null);
    try {
      const res = await claimFallbackOnChain({
        recipient: address,
        token,
        signXdr,
      });
      setClaimTx(res.txHash);
      await loadAll();
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : "Withdraw failed");
    } finally {
      setClaiming(null);
    }
  };

  const handleRefundStray = async (e: React.FormEvent) => {
    e.preventDefault();
    setStrayError(null);
    setStrayRefundTx(null);

    if (!address) {
      openWalletModal();
      return;
    }
    if (!isStrayHashValid) {
      setStrayError("Enter a valid 64-character hex transaction hash.");
      return;
    }
    if (!isStrayMuxValid) {
      setStrayError("Enter a valid non-negative Mux ID (e.g., 0 or 999).");
      return;
    }

    setRefundingStray(true);
    try {
      const res = await refundStrayOnChain({
        caller: address,
        txHash: strayTxHash.trim(),
        muxId: BigInt(strayMuxId.trim()),
        token: strayToken,
        signXdr,
      });
      setStrayRefundTx(res.txHash);
      await loadAll().catch(() => {});
    } catch (err) {
      setStrayError(
        err instanceof Error ? err.message : "Stray refund verification failed"
      );
    } finally {
      setRefundingStray(false);
    }
  };

  return (
    <div className="space-y-8 pb-12">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-serif text-4xl font-normal tracking-[-0.03em] text-white">
            Splits and history
          </h1>
          <p className="mt-2 text-sm text-secondary">
            Inspect deployed routes, live Stellar payouts, and claimable
            balances
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => loadAll()}
            className="craft-btn inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 bg-surface px-4 text-xs font-medium text-white hover:border-white/25"
          >
            <RefreshCw
              strokeWidth={1.5}
              className={`h-4 w-4 text-secondary ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
          <Link
            href="/create"
            prefetch={false}
            className="craft-btn inline-flex h-10 items-center gap-2 rounded-full bg-white pl-4 pr-2 text-xs font-medium text-black hover:bg-white/90"
          >
            <span>New split</span>
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black text-white">
              <Plus strokeWidth={1.5} className="h-4 w-4" />
            </span>
          </Link>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-stellar-alert/35 bg-stellar-alert/10 px-4 py-3 text-xs text-red-200"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => loadAll()}
            className="shrink-0 rounded-lg border border-red-300/30 bg-paper px-3 py-1 font-medium text-red-200"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Strip — Quiet Numbers Only */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/[0.08] bg-surface p-6">
          <div className="text-xs text-secondary">
            {scope === "mine" ? "Your routes (loaded)" : "Protocol routes"}
          </div>
          <div className="mt-2 font-serif text-3xl font-normal tabular-nums tracking-[-0.02em] text-white">
            {loading
              ? "—"
              : scope === "mine"
              ? visibleRoutes.length
              : totalCount}
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-surface p-6">
          <div className="text-xs text-secondary">
            {scope === "mine" ? "Your routed volume" : "Protocol routed volume"}
          </div>
          <div className="mt-2 space-y-1 font-serif text-3xl font-normal tabular-nums tracking-[-0.02em] text-white">
            {loading ? (
              "—"
            ) : volumeEntries.length === 0 ? (
              <span>0.00 XLM</span>
            ) : (
              volumeEntries.map(([code, amt], idx) => (
                <div
                  key={code}
                  className={
                    idx === 0
                      ? "text-3xl leading-tight text-white"
                      : "font-mono text-sm text-secondary"
                  }
                >
                  {fromStroops(amt)} {code}
                </div>
              ))
            )}
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-surface p-6">
          <div className="text-xs text-secondary">Claimable fallback</div>
          {claimables.length > 0 ? (
            <div className="mt-2 space-y-2">
              {claimables.map((c) => (
                <div
                  key={c.token}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="font-mono text-lg font-medium tabular-nums text-white">
                    {fromStroops(c.amount)} {c.code}
                  </span>
                  <button
                    disabled={claiming === c.token}
                    onClick={() => handleClaim(c.token)}
                    className="craft-btn rounded-lg bg-white px-3 py-1 text-xs font-medium text-black disabled:opacity-50"
                  >
                    {claiming === c.token ? "Claiming" : "Withdraw"}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-2 font-serif text-3xl font-normal tabular-nums tracking-[-0.02em] text-muted">
              0.00 XLM
            </div>
          )}
        </div>
      </div>

      {claimTx && (
        <div className="rounded-xl border border-white/15 bg-surface px-4 py-3 text-xs text-white">
          Fallback balance withdrawn ·{" "}
          <a
            href={stellarExpertTxUrl(claimTx)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium underline"
          >
            <span>View on Stellar Expert</span>
            <ArrowUpRight strokeWidth={1.5} className="h-4 w-4" />
          </a>
        </div>
      )}

      {claimError && (
        <div
          role="alert"
          className="rounded-xl border border-stellar-alert/35 bg-stellar-alert/10 px-4 py-3 text-xs text-red-200"
        >
          {claimError}
        </div>
      )}

      {/* Section 1: Deployed Routes */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-white">Deployed routes</h2>
          <div className="inline-flex rounded-lg border border-white/10 bg-surface p-1 text-xs">
            <button
              type="button"
              onClick={() => setScope("all")}
              className={`rounded-md px-3 py-1 font-medium transition-colors duration-150 ${
                scope === "all"
                  ? "bg-elevated text-white"
                  : "text-muted hover:text-white"
              }`}
            >
              All ({totalCount})
            </button>
            <button
              type="button"
              onClick={() => setScope("mine")}
              className={`rounded-md px-3 py-1 font-medium transition-colors duration-150 ${
                scope === "mine"
                  ? "bg-elevated text-white"
                  : "text-muted hover:text-white"
              }`}
            >
              Yours ({myRoutes.length})
            </button>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-surface">
          {loading ? (
            <div className="space-y-3 p-6">
              <div className="h-10 rounded-lg bg-white/[0.04]" />
              <div className="h-10 rounded-lg bg-white/[0.04]" />
            </div>
          ) : visibleRoutes.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm text-secondary">
                {scope === "mine"
                  ? address
                    ? "You have not created any splits with this wallet yet"
                    : "Connect a wallet to filter your own splits"
                  : "No routes created yet"}
              </p>
              <Link
                href="/create"
                prefetch={false}
                className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-white hover:underline"
              >
                <span>Create a split</span>
                <ArrowRight strokeWidth={1.5} className="h-4 w-4" />
              </Link>
            </div>
          ) : (
            <>
              <div className="hidden sm:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-white/[0.08] bg-paper text-xs font-medium text-muted">
                    <tr>
                      <th className="px-6 py-3">Route</th>
                      <th className="px-4 py-3">Rule</th>
                      <th className="px-4 py-3">Payment address</th>
                      <th className="px-4 py-3 text-right">Routed</th>
                      <th className="px-6 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.07]">
                    {visibleRoutes.map((r) => {
                      const meta = loadLocalRouteMeta(r.id);
                      const code = assetCodeForToken(r.token);
                      return (
                        <tr
                          key={r.id}
                          className="transition-colors duration-150 hover:bg-white/[0.03]"
                        >
                          <td className="px-6 py-3">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-white">
                                {meta?.title || `${r.kind.type} #${r.id}`}
                              </span>
                              {address && r.owner === address && (
                                <span className="font-mono text-xs text-muted">
                                  Yours
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-secondary">
                            {r.kind.type}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              onClick={() => {
                                safeCopyText(r.wAddress);
                                setCopiedId(r.id);
                                setTimeout(() => setCopiedId(null), 1500);
                              }}
                              className="inline-flex items-center gap-2 font-mono text-xs text-secondary transition-colors hover:text-white"
                            >
                              <span>{shortAddr(r.wAddress)}</span>
                              {copiedId === r.id ? (
                                <Check
                                  strokeWidth={1.5}
                                  className="h-4 w-4 text-white"
                                />
                              ) : (
                                <Copy strokeWidth={1.5} className="h-4 w-4" />
                              )}
                            </button>
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs font-medium tabular-nums text-white">
                            {fromStroops(r.totalRouted)} {code}
                          </td>
                          <td className="px-6 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <Link
                                href={shareRouteHref(r.id)}
                                prefetch={false}
                                className="rounded-lg border border-white/10 bg-paper px-3 py-2 text-xs font-medium text-white transition-colors hover:border-white/25"
                              >
                                Share
                              </Link>
                              <Link
                                href={payRouteHref(r.id)}
                                prefetch={false}
                                className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-2 text-xs font-medium text-black transition-colors hover:bg-white/90"
                              >
                                <span>Pay</span>
                                <ArrowUpRight
                                  strokeWidth={1.5}
                                  className="h-4 w-4"
                                />
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="divide-y divide-white/[0.07] sm:hidden">
                {visibleRoutes.map((r) => {
                  const meta = loadLocalRouteMeta(r.id);
                  const code = assetCodeForToken(r.token);
                  return (
                    <div key={r.id} className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-white">
                              {meta?.title || `${r.kind.type} #${r.id}`}
                            </span>
                            <span className="font-mono text-xs text-muted">
                              {r.kind.type}
                            </span>
                          </div>
                          <div className="mt-1 font-mono text-xs text-muted">
                            {shortAddr(r.wAddress)}
                          </div>
                        </div>
                        <div className="font-mono text-xs font-medium tabular-nums text-white">
                          {fromStroops(r.totalRouted)} {code}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <Link
                          href={shareRouteHref(r.id)}
                          prefetch={false}
                          className="flex-1 rounded-lg border border-white/10 bg-paper py-2 text-center text-xs font-medium text-white"
                        >
                          Share
                        </Link>
                        <Link
                          href={payRouteHref(r.id)}
                          prefetch={false}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-white py-2 text-xs font-medium text-black"
                        >
                          <span>Pay</span>
                          <ArrowUpRight strokeWidth={1.5} className="h-4 w-4" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
        {oldestCheckedId > 1 && (
          <div className="flex justify-center pt-1">
            <button
              type="button"
              disabled={loadingMore}
              onClick={loadMoreRoutes}
              className="craft-btn rounded-lg border border-white/10 bg-surface px-4 py-2 text-xs font-medium text-white hover:border-white/25 disabled:opacity-50"
            >
              {loadingMore
                ? "Loading older routes"
                : `Load older routes (${routes.length} of ${totalCount} loaded)`}
            </button>
          </div>
        )}
      </section>

      {/* Section 2: Scannable Transaction History */}
      <section className="space-y-3">
        <h2 className="text-sm font-medium text-white">
          Transaction history (Stellar RPC)
        </h2>
        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-surface">
          {payouts.length === 0 ? (
            <div className="space-y-2 p-8 text-center text-sm text-secondary">
              <div>No payouts inside the recent RPC retention window</div>
              {CONTRACT_ID && (
                <a
                  href={stellarExpertContractUrl(CONTRACT_ID)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-white underline"
                >
                  <span>View full contract history on Stellar Expert</span>
                  <ArrowUpRight strokeWidth={1.5} className="h-4 w-4" />
                </a>
              )}
            </div>
          ) : (
            <>
              <div className="hidden sm:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-white/[0.08] bg-paper text-xs font-medium text-muted">
                    <tr>
                      <th className="px-6 py-3">Status</th>
                      <th className="px-4 py-3">Route</th>
                      <th className="px-4 py-3">Method</th>
                      <th className="px-4 py-3">Sender</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-6 py-3 text-right">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.07]">
                    {payouts.map((ev, i) => {
                      const code = assetCodeForToken(ev.token);
                      const isRouted = ev.kind === "routed";
                      const statusLabel = isRouted
                        ? "Settled"
                        : ev.kind === "stray_refunded"
                        ? "Stray refunded"
                        : "Guard refunded";
                      const methodLabel =
                        ev.channel === "w_direct"
                          ? "CAP-84 atomic"
                          : ev.channel === "muxed" || ev.channel === "refund"
                          ? "Direct sweep"
                          : ev.channel === "stray"
                          ? "Stray recovery"
                          : "Checkout split";

                      return (
                        <tr
                          key={`${ev.txHash}-${i}`}
                          className="transition-colors duration-150 hover:bg-white/[0.03]"
                        >
                          <td className="px-6 py-3 text-xs text-white">
                            {statusLabel}
                          </td>
                          <td className="px-4 py-3 font-medium text-white">
                            Route #{ev.muxId}
                          </td>
                          <td className="px-4 py-3 text-xs text-secondary">
                            {methodLabel}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-muted">
                            {shortAddr(ev.from)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs font-medium tabular-nums text-white">
                            {fromStroops(ev.amount)} {code}
                          </td>
                          <td className="px-6 py-3 text-right">
                            <a
                              href={stellarExpertTxUrl(ev.txHash)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-xs text-secondary transition-colors hover:text-white"
                            >
                              <span>L{ev.ledger}</span>
                              <ArrowUpRight strokeWidth={1.5} className="h-4 w-4" />
                            </a>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="divide-y divide-white/[0.07] sm:hidden">
                {payouts.map((ev, i) => {
                  const code = assetCodeForToken(ev.token);
                  const isRouted = ev.kind === "routed";
                  return (
                    <div
                      key={`${ev.txHash}-${i}`}
                      className="flex items-center justify-between gap-3 p-4 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-white">
                            Route #{ev.muxId}
                          </span>
                          <span className="text-muted">
                            {isRouted ? "Settled" : "Refunded"}
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-xs text-muted">
                          {shortAddr(ev.from)} · L{ev.ledger}
                        </div>
                      </div>
                      <a
                        href={stellarExpertTxUrl(ev.txHash)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono font-medium tabular-nums text-white underline"
                      >
                        <span>
                          {fromStroops(ev.amount)} {code}
                        </span>
                        <ArrowUpRight strokeWidth={1.5} className="h-4 w-4" />
                      </a>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Section 3: Stray-Payment Recovery */}
      <section className="rounded-2xl border border-white/[0.08] bg-surface p-6">
        <h2 className="font-serif text-xl font-normal tracking-[-0.02em] text-white">
          Stray-payment recovery
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-secondary">
          Sent funds to an unused route number or sent the wrong coin to an
          active split? Trigger an automatic refund within 30 days straight back
          to the original sender.
        </p>

        {IS_STATIC_EXPORT ? (
          <p className="mt-4 rounded-xl border border-white/10 bg-paper px-4 py-3 text-xs leading-relaxed text-secondary">
            Stray-payment attestation requires a Node.js host (localhost or
            Vercel) for <code className="font-mono text-white">/api/verify-muxed</code>.
          </p>
        ) : (
          <form
            noValidate
            onSubmit={handleRefundStray}
            className="mt-6 grid gap-4 sm:grid-cols-12 sm:items-end"
          >
            <div className="sm:col-span-6">
              <label
                htmlFor="stray-tx"
                className="block text-xs font-medium text-secondary"
              >
                Transaction hash (64 hex chars)
              </label>
              <input
                id="stray-tx"
                type="text"
                placeholder="980e656d..."
                value={strayTxHash}
                onChange={(e) => {
                  setStrayError(null);
                  setStrayTxHash(e.target.value);
                }}
                className="mt-2 h-10 w-full rounded-lg border border-white/10 bg-paper px-3 font-mono text-xs text-white placeholder:text-muted focus:border-white focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="stray-mux"
                className="block text-xs font-medium text-secondary"
              >
                Route ID
              </label>
              <input
                id="stray-mux"
                type="text"
                inputMode="numeric"
                value={strayMuxId}
                onChange={(e) => {
                  setStrayError(null);
                  setStrayMuxId(e.target.value);
                }}
                className="mt-2 h-10 w-full rounded-lg border border-white/10 bg-paper px-3 font-mono text-xs tabular-nums text-white focus:border-white focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="stray-asset"
                className="block text-xs font-medium text-secondary"
              >
                Asset
              </label>
              <select
                id="stray-asset"
                value={strayToken}
                onChange={(e) => {
                  setStrayError(null);
                  setStrayToken(e.target.value);
                }}
                className="mt-2 h-10 w-full rounded-lg border border-white/10 bg-paper px-3 py-0 font-mono text-xs leading-10 text-white focus:border-white focus:outline-none"
              >
                {ASSET_OPTIONS.map((a) => (
                  <option key={a.sacId} value={a.sacId} className="bg-surface">
                    {a.code}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={
                  refundingStray ||
                  (!!address && (!isStrayHashValid || !isStrayMuxValid))
                }
                className="craft-btn h-10 w-full rounded-lg bg-white px-4 text-xs font-medium text-black hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {refundingStray ? "Refunding" : "Refund"}
              </button>
            </div>
          </form>
        )}

        {strayError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-stellar-alert/35 bg-stellar-alert/10 px-4 py-3 text-xs text-red-200"
          >
            {strayError}
          </div>
        )}

        {strayRefundTx && (
          <a
            href={stellarExpertTxUrl(strayRefundTx)}
            target="_blank"
            rel="noreferrer"
            className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-white underline"
          >
            <span>Stray deposit refunded to sender · View transaction</span>
            <ArrowUpRight strokeWidth={1.5} className="h-4 w-4" />
          </a>
        )}
      </section>
    </div>
  );
}

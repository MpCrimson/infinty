"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, ShieldCheck, Zap, ExternalLink } from "lucide-react";
import { useWallet } from "@/components/WalletContext";
import { safeCopyText, shortAddr } from "@/components/AppShell";
import {
  CONTRACT_ID,
  IS_STATIC_EXPORT,
  ParsedRoute,
  assetCodeForToken,
  computeSplitStroops,
  computeWaterfallStroops,
  depositAndRouteOnChain,
  fetchRoute,
  fromStroops,
  isAllowlistedAsset,
  isValidAmountInput,
  loadLocalRouteMeta,
  sendDirectMuxedOnChain,
  shareRouteHref,
  stellarExpertContractUrl,
  stellarExpertTxUrl,
  sweepMuxedOnChain,
  toStroops,
} from "@/lib/stellar";

const BAR_COLORS = [
  "bg-white",
  "bg-neutral-400",
  "bg-neutral-500",
  "bg-neutral-600",
];

export default function CheckoutClient() {
  const params = useParams();
  const searchParams = useSearchParams();
  const rawId = params?.id ?? searchParams?.get("id") ?? "";
  const muxId = Number(rawId);
  const { address, mode: walletMode, openWalletModal, signXdr } = useWallet();

  const [route, setRoute] = useState<ParsedRoute | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [amount, setAmount] = useState("10");
  const [payTab, setPayTab] = useState<"atomic" | "direct">("atomic");

  const [paying, setPaying] = useState(false);
  const [step, setStep] = useState<0 | 1 | 2 | 3>(0);
  const [lastTx, setLastTx] = useState<string | null>(null);
  const [atomicError, setAtomicError] = useState<string | null>(null);

  const [copiedW, setCopiedW] = useState(false);
  const [directTxHash, setDirectTxHash] = useState("");
  const [sendingDirect, setSendingDirect] = useState(false);
  const [sweeping, setSweeping] = useState(false);
  const [sweepTx, setSweepTx] = useState<string | null>(null);
  const [directError, setDirectError] = useState<string | null>(null);

  const meta =
    Number.isSafeInteger(muxId) && muxId > 0 ? loadLocalRouteMeta(muxId) : null;

  const reloadRoute = async (isRefresh = false, isCancelled?: () => boolean) => {
    if (!Number.isSafeInteger(muxId) || muxId <= 0) {
      if (!isCancelled?.()) {
        setRoute(null);
        setLoading(false);
      }
      return;
    }
    if (!isRefresh && !isCancelled?.()) {
      setLoading(true);
      setRoute(null);
      setStep(0);
      setLastTx(null);
      setAtomicError(null);
      setDirectTxHash("");
      setSweepTx(null);
      setDirectError(null);
    }
    if (!isCancelled?.()) setLoadError(null);
    try {
      const r = await fetchRoute(muxId);
      if (isCancelled?.()) return;
      setRoute((prev) => (r ? r : isRefresh ? prev : null));
    } catch (err) {
      if (isCancelled?.()) return;
      if (!isRefresh) {
        setLoadError(
          err instanceof Error
            ? err.message
            : "Failed to load route from Stellar RPC."
        );
      }
    } finally {
      if (!isCancelled?.()) setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    reloadRoute(false, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [muxId]);

  if (loading) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-white/[0.09] bg-surface p-10 text-center text-sm text-secondary">
        Loading route #{muxId} from Stellar Protocol 30
      </div>
    );
  }

  if (loadError && !route) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-stellar-alert/35 bg-stellar-alert/10 p-8 text-center">
        <div className="font-mono text-xs text-red-300">RPC error</div>
        <h1 className="mt-2 font-serif text-xl font-normal text-white">
          Could not load route #{muxId}
        </h1>
        <p className="mt-1.5 text-xs text-red-200">{loadError}</p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            reloadRoute();
          }}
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
  const isTrustedAsset = isAllowlistedAsset(route.token);
  const amountSyntaxOk = isValidAmountInput(amount);
  const amountStroops = amountSyntaxOk ? toStroops(amount) : 0n;
  const displayAmount = fromStroops(amountStroops);
  const isAmountValid = amountStroops > 0n && amountStroops >= route.minAmount;
  const isDirectHashValid = /^[0-9a-f]{64}$/i.test(directTxHash.trim());
  const isExpired =
    route.deadlineTs > 0 && Math.floor(Date.now() / 1000) > route.deadlineTs;

  const previewRows: {
    label: string;
    subtitle: string | null;
    pct?: number;
    shareStroops: bigint;
  }[] = [];

  if (route.kind.type === "Split") {
    const payouts = computeSplitStroops(
      amountStroops,
      route.kind.shares.map((s) => s.bps)
    );
    route.kind.shares.forEach((s, idx) => {
      const custom = meta?.labels?.[s.recipient];
      previewRows.push({
        label: custom || shortAddr(s.recipient),
        subtitle: custom ? shortAddr(s.recipient) : null,
        pct: s.bps / 100,
        shareStroops: payouts[idx] ?? 0n,
      });
    });
  } else {
    const remainingCapStroops =
      route.kind.cap > route.kind.paid ? route.kind.cap - route.kind.paid : 0n;
    const wfPayouts = computeWaterfallStroops(
      amountStroops,
      remainingCapStroops,
      route.kind.overflow.map((s) => s.bps)
    );
    const primaryCustom = meta?.labels?.[route.kind.primary];
    const primaryLabel = primaryCustom
      ? primaryCustom.includes("Priority 1")
        ? primaryCustom
        : `${primaryCustom} (Priority 1)`
      : `${shortAddr(route.kind.primary)} (Priority 1)`;
    previewRows.push({
      label: primaryLabel,
      subtitle: primaryCustom ? shortAddr(route.kind.primary) : null,
      shareStroops: wfPayouts.primary,
    });
    route.kind.overflow.forEach((s, idx) => {
      const custom = meta?.labels?.[s.recipient];
      previewRows.push({
        label: custom || shortAddr(s.recipient),
        subtitle: custom ? shortAddr(s.recipient) : null,
        pct: s.bps / 100,
        shareStroops: wfPayouts.overflow[idx] ?? 0n,
      });
    });
  }

  const handlePayAtomic = async () => {
    setAtomicError(null);
    setLastTx(null);
    if (!isTrustedAsset) {
      setAtomicError(
        "Unverified custom token contract blocked on hosted checkout."
      );
      return;
    }
    if (!address) {
      openWalletModal();
      return;
    }
    if (!isAmountValid) return;

    setPaying(true);
    setStep(1);
    try {
      const res = await depositAndRouteOnChain({
        from: address,
        muxId: route.id,
        amount: amountStroops,
        signXdr,
        onSigned: () => setStep(2),
      });
      setStep(3);
      setLastTx(res.txHash);
      void reloadRoute(true).catch(() => {});
    } catch (err) {
      setStep(0);
      setAtomicError(err instanceof Error ? err.message : "Payment failed");
    } finally {
      setPaying(false);
    }
  };

  const handleSendDirectW = async () => {
    setDirectError(null);
    setSweepTx(null);
    if (!isTrustedAsset) {
      setDirectError(
        "Unverified custom token contract blocked on hosted checkout."
      );
      return;
    }
    if (!address) {
      openWalletModal();
      return;
    }
    if (amountStroops <= 0n) {
      setDirectError("Enter an amount greater than 0 above first.");
      return;
    }
    setSendingDirect(true);
    try {
      const res = await sendDirectMuxedOnChain({
        from: address,
        token: route.token,
        muxId: route.id,
        amount: amountStroops,
        signXdr,
      });
      setDirectTxHash(res.txHash);
    } catch (err) {
      setDirectError(
        err instanceof Error ? err.message : "Direct transfer failed"
      );
    } finally {
      setSendingDirect(false);
    }
  };

  const handleSweep = async () => {
    setDirectError(null);
    setSweepTx(null);
    if (!isTrustedAsset) {
      setDirectError(
        "Unverified custom token contract blocked on hosted checkout."
      );
      return;
    }
    if (!address) {
      openWalletModal();
      return;
    }
    if (!isDirectHashValid) {
      setDirectError("Enter a valid 64-character hex transaction hash.");
      return;
    }
    setSweeping(true);
    try {
      const res = await sweepMuxedOnChain({
        caller: address,
        txHash: directTxHash.trim(),
        muxId: route.id,
        signXdr,
      });
      setSweepTx(res.txHash);
      void reloadRoute(true).catch(() => {});
    } catch (err) {
      setDirectError(err instanceof Error ? err.message : "Distribute failed");
    } finally {
      setSweeping(false);
    }
  };

  const wfPercent =
    route.kind.type === "Waterfall" && route.kind.cap > 0n
      ? Math.min(100, Number((route.kind.paid * 100n) / route.kind.cap))
      : 0;

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div
            className={`inline-flex items-center gap-1.5 text-xs ${
              isTrustedAsset ? "text-verified" : "text-amber-300"
            }`}
          >
            <ShieldCheck strokeWidth={1.5} className="h-4 w-4" />
            <span>
              {isTrustedAsset
                ? "Verified on-chain · Immutable rule"
                : "Unverified custom token contract · Checkout blocked"}
            </span>
          </div>
          <h1 className="mt-2 font-serif text-4xl font-normal tracking-[-0.03em] text-white">
            {meta?.title || `${route.kind.type} #${route.id}`}
          </h1>
        </div>
        <Link
          href={shareRouteHref(route.id)}
          prefetch={false}
          className="craft-btn inline-flex h-10 items-center rounded-lg border border-white/10 bg-surface px-4 text-xs font-medium text-white hover:border-white/25"
        >
          Share link and QR
        </Link>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN — PAYMENT DETAILS */}
        <section className="space-y-5 rounded-2xl border border-white/[0.09] bg-surface p-6 lg:col-span-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-white">Payment details</h2>
            <span className="rounded-md border border-white/10 bg-paper px-2.5 py-1 font-mono text-xs text-secondary">
              {route.kind.type} · {assetCode}
            </span>
          </div>

          {route.kind.type === "Waterfall" && (
            <div className="rounded-xl border border-white/[0.08] bg-paper p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-white">
                  Waterfall priority progress
                </span>
                <span className="font-mono font-medium tabular-nums text-white">
                  {wfPercent}%
                </span>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  style={{ width: `${wfPercent}%` }}
                  className="h-full bg-white transition-[width] duration-300"
                />
              </div>
              <div className="mt-2 font-mono text-xs tabular-nums text-muted">
                {fromStroops(route.kind.paid)} / {fromStroops(route.kind.cap)}{" "}
                {assetCode} filled before overflow split
              </div>
            </div>
          )}

          {route.kind.type === "Split" && (
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-paper">
              {route.kind.shares.map((s, i) => (
                <div
                  key={s.recipient}
                  style={{ width: `${s.bps / 100}%` }}
                  className={BAR_COLORS[i % BAR_COLORS.length]}
                />
              ))}
            </div>
          )}

          <div>
            <div className="text-xs text-secondary">
              How your{" "}
              <span className="font-mono font-medium tabular-nums text-white">
                {displayAmount} {assetCode}
              </span>{" "}
              will be distributed
            </div>
            <div className="mt-3 divide-y divide-white/[0.07] rounded-xl border border-white/[0.08] bg-paper">
              {previewRows.map((r, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between px-4 py-3 text-sm"
                >
                  <div className="min-w-0 pr-3">
                    <div className="truncate font-medium text-white">
                      {r.label}
                    </div>
                    {r.subtitle && (
                      <div className="font-mono text-xs text-muted">
                        {r.subtitle}
                      </div>
                    )}
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="font-medium text-white">
                      {fromStroops(r.shareStroops)} {assetCode}
                    </div>
                    {r.pct !== undefined && (
                      <div className="text-xs text-muted">{r.pct}%</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2 border-t border-white/[0.08] pt-4 text-xs text-secondary">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <Zap strokeWidth={1.5} className="h-4 w-4 text-secondary" />
                Settlement
              </span>
              <span className="font-medium text-white">
                ~5s · 0% protocol fee (+ Stellar fee)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Total routed to date</span>
              <span className="font-mono font-medium tabular-nums text-white">
                {fromStroops(route.totalRouted)} {assetCode}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>CAP-84 W-address</span>
              <span className="font-mono text-white">
                {shortAddr(route.wAddress)}
              </span>
            </div>
            {CONTRACT_ID && (
              <div className="flex items-center justify-between">
                <span>Smart contract</span>
                <a
                  href={stellarExpertContractUrl(CONTRACT_ID)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-white transition-colors hover:text-white/75"
                >
                  {shortAddr(CONTRACT_ID)}
                  <ExternalLink strokeWidth={1.5} className="h-3.5 w-3.5" />
                </a>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN — PAYMENT ACTION */}
        <section className="rounded-2xl border border-white/[0.09] bg-surface p-6 lg:col-span-6">
          <h2 className="text-sm font-medium text-white">Complete payment</h2>

          <div className="mt-4 grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-paper p-1">
            <button
              type="button"
              onClick={() => setPayTab("atomic")}
              className={`rounded-md py-2 text-xs font-medium transition-colors duration-150 ${
                payTab === "atomic"
                  ? "bg-elevated text-white"
                  : "text-muted hover:text-white"
              }`}
            >
              1-Click atomic pay
            </button>
            <button
              type="button"
              onClick={() => setPayTab("direct")}
              className={`rounded-md py-2 text-xs font-medium transition-colors duration-150 ${
                payTab === "direct"
                  ? "bg-elevated text-white"
                  : "text-muted hover:text-white"
              }`}
            >
              Direct W-address
            </button>
          </div>

          <div className="mt-6">
            <label
              htmlFor="pay-amount"
              className="text-xs font-medium text-secondary"
            >
              Amount to pay
            </label>
            <div className="mt-2 flex items-center justify-between rounded-xl border border-white/10 bg-paper px-4 py-3 focus-within:border-white">
              <span className="rounded-md border border-white/10 bg-elevated px-2.5 py-1 font-mono text-xs font-medium text-white">
                {assetCode}
              </span>
              <input
                id="pay-amount"
                type="number"
                min="0"
                step="any"
                value={amount}
                onChange={(e) => {
                  setAtomicError(null);
                  setDirectError(null);
                  setAmount(e.target.value);
                }}
                aria-label="Payment amount"
                className="w-40 bg-transparent text-right font-mono text-3xl font-medium tabular-nums text-white focus:outline-none"
              />
            </div>
            {amount !== "" && !amountSyntaxOk && (
              <p className="mt-1.5 text-xs text-amber-400">
                Enter a valid amount (up to 7 decimals)
              </p>
            )}
            {amount !== "" && amountSyntaxOk && amountStroops <= 0n && (
              <p className="mt-1.5 text-xs text-amber-400">
                Enter an amount greater than 0
              </p>
            )}
            {amount !== "" &&
              amountSyntaxOk &&
              amountStroops > 0n &&
              route.minAmount > 0n &&
              amountStroops < route.minAmount && (
                <p className="mt-1.5 text-xs text-amber-400">
                  Amount is below the minimum of {fromStroops(route.minAmount)}{" "}
                  {assetCode}
                </p>
              )}
            {route.minAmount > 0n && (
              <p className="mt-1.5 text-right font-mono text-xs tabular-nums text-muted">
                Minimum: {fromStroops(route.minAmount)} {assetCode}
              </p>
            )}
          </div>

          {!isTrustedAsset && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-amber-400/35 bg-amber-400/10 px-4 py-3 text-xs leading-relaxed text-amber-200"
            >
              This route references an unverified token contract (
              <span className="font-mono">{shortAddr(route.token)}</span>). To
              protect your wallet from malicious token sub-invocations, hosted
              checkout only permits standard XLM and USDC Stellar Asset
              Contracts.
            </div>
          )}

          {isExpired && (
            <div className="mt-4 rounded-xl border border-amber-400/35 bg-amber-400/10 px-4 py-3 text-xs text-amber-200">
              This route expired on{" "}
              {new Date(route.deadlineTs * 1000).toLocaleString()}
            </div>
          )}

          {payTab === "atomic" ? (
            <div className="mt-6">
              {atomicError && (
                <div
                  role="alert"
                  className="mb-4 rounded-xl border border-stellar-alert/35 bg-stellar-alert/10 px-4 py-3 text-xs text-red-200"
                >
                  {atomicError}
                </div>
              )}

              <button
                disabled={
                  !isTrustedAsset ||
                  paying ||
                  isExpired ||
                  (!!address && !isAmountValid)
                }
                onClick={handlePayAtomic}
                className="craft-btn h-12 w-full rounded-full bg-white text-sm font-medium text-black hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {paying
                  ? walletMode === "demo"
                    ? "Signing and splitting with Demo Wallet"
                    : "Confirm in wallet"
                  : !address
                  ? "Connect wallet to pay"
                  : `Pay ${displayAmount} ${assetCode}`}
              </button>

              {step > 0 && (
                <div className="mt-4 rounded-xl border border-white/[0.08] bg-paper p-4 text-center">
                  <div className="flex items-center justify-center gap-2 text-xs text-muted">
                    <span
                      className={
                        step >= 2
                          ? "font-medium text-verified"
                          : "font-medium text-white"
                      }
                    >
                      1. {step >= 2 ? "Signed" : "Signing"}
                    </span>
                    <span>→</span>
                    <span
                      className={
                        step >= 3
                          ? "font-medium text-verified"
                          : step === 2
                          ? "font-medium text-white"
                          : ""
                      }
                    >
                      2.{" "}
                      {step >= 3
                        ? "Split"
                        : step === 2
                        ? "Splitting"
                        : "Split"}
                    </span>
                    <span>→</span>
                    <span
                      className={step >= 3 ? "font-medium text-verified" : ""}
                    >
                      3. Settled
                    </span>
                  </div>
                  {lastTx && (
                    <a
                      href={stellarExpertTxUrl(lastTx)}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-block text-xs font-medium text-white underline transition-colors hover:text-white/75"
                    >
                      View transaction on Stellar Expert ↗
                    </a>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-6 space-y-4">
              <p className="text-xs leading-relaxed text-secondary">
                Send {assetCode} directly from any wallet to this{" "}
                <span className="font-mono text-white">W...</span> address with
                no memo. Because plain token transfers do not invoke contract
                code, click <strong className="text-white">Distribute</strong>{" "}
                within 30 days to settle the split on-chain.
              </p>

              <div className="flex flex-col items-center rounded-xl border border-white/[0.08] bg-paper p-4">
                <div className="rounded-lg bg-white p-2.5">
                  <QRCodeSVG value={route.wAddress} size={136} />
                </div>
                <div className="mt-3 flex w-full items-start gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-lg border border-white/10 bg-surface px-3 py-2 font-mono text-xs leading-relaxed text-white">
                    {route.wAddress}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      safeCopyText(route.wAddress);
                      setCopiedW(true);
                      setTimeout(() => setCopiedW(false), 1500);
                    }}
                    className="craft-btn inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-surface px-3 text-xs font-medium text-white hover:border-white/25"
                  >
                    {copiedW ? (
                      <>
                        <Check
                          strokeWidth={1.5}
                          className="h-4 w-4 text-verified"
                        />{" "}
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy
                          strokeWidth={1.5}
                          className="h-4 w-4 text-secondary"
                        />{" "}
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-3 border-t border-white/[0.08] pt-4">
                {IS_STATIC_EXPORT ? (
                  <p className="rounded-xl border border-white/10 bg-paper px-4 py-3 text-xs leading-relaxed text-secondary">
                    Direct W-address sweep verification requires a Node.js host
                    (localhost or Vercel). Use{" "}
                    <strong className="text-white">1-Click atomic pay</strong>{" "}
                    here to settle directly on Stellar Testnet.
                  </p>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="direct-tx"
                        className="text-xs font-medium text-secondary"
                      >
                        Settle a direct W-address transfer
                      </label>
                      <button
                        type="button"
                        disabled={
                          !isTrustedAsset ||
                          sendingDirect ||
                          sweeping ||
                          (!!address && amountStroops <= 0n)
                        }
                        onClick={handleSendDirectW}
                        className="text-xs font-medium text-white transition-colors hover:text-white/75 disabled:opacity-40"
                      >
                        {sendingDirect
                          ? "Sending"
                          : `Simulate ${
                              amountStroops > 0n
                                ? fromStroops(amountStroops)
                                : "0"
                            } ${assetCode} send`}
                      </button>
                    </div>

                    <div className="flex gap-2">
                      <input
                        id="direct-tx"
                        type="text"
                        placeholder="Paste 64-char transfer tx hash"
                        value={directTxHash}
                        onChange={(e) => {
                          setDirectError(null);
                          setSweepTx(null);
                          setDirectTxHash(e.target.value);
                        }}
                        className="h-10 min-w-0 flex-1 rounded-lg border border-white/10 bg-paper px-3 font-mono text-xs text-white placeholder:text-muted focus:border-white focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={
                          !isTrustedAsset ||
                          sweeping ||
                          sendingDirect ||
                          (!!address && !isDirectHashValid)
                        }
                        onClick={handleSweep}
                        className="craft-btn h-10 shrink-0 rounded-lg bg-white px-4 text-xs font-medium text-black hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {sweeping ? "Distributing" : "Distribute"}
                      </button>
                    </div>
                  </>
                )}

                {directError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-stellar-alert/35 bg-stellar-alert/10 px-4 py-2.5 text-xs text-red-200"
                  >
                    {directError}
                  </div>
                )}

                {sweepTx && (
                  <a
                    href={stellarExpertTxUrl(sweepTx)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-xs font-medium text-verified underline"
                  >
                    Verified and distributed · View sweep transaction ↗
                  </a>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

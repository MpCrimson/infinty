"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Plus, X, Check } from "lucide-react";
import { StrKey } from "@stellar/stellar-sdk";
import { useWallet } from "@/components/WalletContext";
import { shortAddr } from "@/components/AppShell";
import {
  ASSET_OPTIONS,
  XLM_SAC_ID,
  computeSplitStroops,
  computeWaterfallStroops,
  createRouteOnChain,
  fromStroops,
  isValidAmountInput,
  saveLocalRouteMeta,
  shareRouteHref,
  toStroops,
} from "@/lib/stellar";

interface RecipientRow {
  label: string;
  address: string;
  pct: string;
}

const BAR_COLORS = [
  "bg-white",
  "bg-neutral-400",
  "bg-neutral-500",
  "bg-neutral-600",
  "bg-neutral-700",
];

const DEMO_PARTNER_A =
  "GCPFYMUNZYAQ4KJXJ6UJX7TP5S2M466RC6LCV2E5SIKQUZRDVG7EWP6J";
const DEMO_PARTNER_B =
  "GANG4JQITI57J44BUFWAPVDWTFJYU6UWJPCN435TFWET7FGDLSZA35X7";

export default function CreateSplitPage() {
  const router = useRouter();
  const { address, mode: walletMode, openWalletModal, signXdr } = useWallet();

  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<"Split" | "Waterfall">("Split");
  const [tokenSac, setTokenSac] = useState<string>(XLM_SAC_ID);
  const [rows, setRows] = useState<RecipientRow[]>([
    { label: "Recipient 1", address: "", pct: "80" },
    { label: "Recipient 2", address: "", pct: "20" },
  ]);

  const [wfPrimary, setWfPrimary] = useState("");
  const [wfCap, setWfCap] = useState("50");
  const [previewSample, setPreviewSample] = useState<number>(100);

  const [showGuards, setShowGuards] = useState(false);
  const [minAmount, setMinAmount] = useState("");
  const [deadlineHours, setDeadlineHours] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const assetCode =
    ASSET_OPTIONS.find((a) => a.sacId === tokenSac)?.code || "XLM";

  const rowBps = rows.map((r) => {
    const num = Number(r.pct);
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) : 0;
  });
  const totalBps = rowBps.reduce((acc, b) => acc + b, 0);
  const totalPct = totalBps / 100;
  const allPositiveBps = rowBps.every((b) => b > 0);
  const is100 = totalBps === 10_000 && allPositiveBps;

  const clearErr = () => {
    if (error) setError(null);
  };

  const splitEqually = () => {
    clearErr();
    const n = rows.length;
    if (n === 0) return;
    const base = Math.floor(10000 / n) / 100;
    setRows(
      rows.map((r, i) => ({
        ...r,
        pct:
          i === 0
            ? (100 - base * (n - 1)).toFixed(2).replace(/\.00$/, "")
            : base.toFixed(2).replace(/\.00$/, ""),
      }))
    );
  };

  const addRecipient = () => {
    clearErr();
    if (rows.length >= 10) return;
    setRows([
      ...rows,
      { label: `Recipient ${rows.length + 1}`, address: "", pct: "0" },
    ]);
  };

  const removeRecipient = (idx: number) => {
    clearErr();
    if (rows.length <= 1) return;
    setRows(rows.filter((_, i) => i !== idx));
  };

  const updateRow = (idx: number, patch: Partial<RecipientRow>) => {
    clearErr();
    setRows(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const fillDemo = () => {
    clearErr();
    const selfAddr = address || DEMO_PARTNER_A;
    const altPartner =
      selfAddr === DEMO_PARTNER_B
        ? DEMO_PARTNER_A
        : DEMO_PARTNER_B;
    const thirdPartner =
      selfAddr === DEMO_PARTNER_A
        ? "GCVC4TKLXCC2UUX54AHIQXID7PCRNB7ZYZ2RFN4N6VDX3YHALO3ONVXM"
        : DEMO_PARTNER_A;
    if (mode === "Waterfall") {
      setTitle("Investor Waterfall Demo");
      setWfPrimary(altPartner);
      setWfCap("50");
      setPreviewSample(100);
      setRows([
        { label: "Creator", address: selfAddr, pct: "80" },
        { label: "Partner", address: thirdPartner === selfAddr ? DEMO_PARTNER_B : thirdPartner, pct: "20" },
      ]);
    } else {
      setTitle("Studio Revenue Split");
      setRows([
        { label: "You", address: selfAddr, pct: "80" },
        { label: "Partner", address: altPartner, pct: "20" },
      ]);
    }
  };

  // Exact BigInt stroop preview matching contracts/mux_route/src/lib.rs (floor + dust to index 0).
  const previewSampleStroops = BigInt(previewSample) * 10_000_000n;
  const wfCapStroops = isValidAmountInput(wfCap) ? toStroops(wfCap) : 0n;
  const wfPreview =
    mode === "Waterfall"
      ? computeWaterfallStroops(previewSampleStroops, wfCapStroops, rowBps)
      : null;
  const splitPreview =
    mode === "Split" ? computeSplitStroops(previewSampleStroops, rowBps) : null;
  const previewPrimaryStroops = wfPreview ? wfPreview.primary : 0n;
  const previewRowStroops = wfPreview ? wfPreview.overflow : splitPreview ?? [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!address) {
      openWalletModal();
      return;
    }

    if (mode === "Waterfall") {
      if (
        !StrKey.isValidEd25519PublicKey(wfPrimary.trim()) &&
        !StrKey.isValidContract(wfPrimary.trim())
      ) {
        setError("Enter a valid Stellar address for Priority 1 (Primary wallet).");
        return;
      }
      if (!isValidAmountInput(wfCap) || toStroops(wfCap) <= 0n) {
        setError("Waterfall cap must be a valid amount greater than 0 (up to 7 decimals).");
        return;
      }
    }

    if (!is100) {
      setError(
        !allPositiveBps
          ? "Every recipient must have at least 0.01%."
          : `${mode === "Waterfall" ? "Overflow shares" : "Percentages"} must total exactly 100% (currently ${totalPct.toFixed(2)}%).`
      );
      return;
    }

    let shares: { recipient: string; bps: number }[];
    try {
      shares = rows.map((r, i) => {
        const addr = r.address.trim();
        const rowName =
          r.label.trim() ||
          `${mode === "Waterfall" ? "Overflow recipient" : "Recipient"} ${i + 1}`;
        if (
          !StrKey.isValidEd25519PublicKey(addr) &&
          !StrKey.isValidContract(addr)
        ) {
          throw new Error(`Enter a valid Stellar address for ${rowName}.`);
        }
        const bps = rowBps[i] ?? 0;
        if (bps <= 0) throw new Error(`${rowName} must have at least 0.01%.`);
        return { recipient: addr, bps };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid recipient");
      return;
    }

    if (shares.reduce((s, x) => s + x.bps, 0) !== 10_000) {
      setError("Shares must sum to exactly 100.00% (10,000 bps).");
      return;
    }

    if (new Set(shares.map((s) => s.recipient)).size !== shares.length) {
      setError("Each recipient must have a unique Stellar address.");
      return;
    }

    const cleanMin = minAmount.trim();
    if (cleanMin !== "" && !isValidAmountInput(cleanMin)) {
      setError("Minimum payment must be a valid non-negative number (up to 7 decimals).");
      return;
    }

    const cleanDeadline = deadlineHours.trim();
    let deadlineSeconds = 0;
    if (cleanDeadline !== "") {
      const deadlineNum = Number(cleanDeadline);
      if (!Number.isFinite(deadlineNum) || deadlineNum < 0 || deadlineNum > 87_600) {
        setError("Deadline must be between 0 and 87,600 hours (10 years).");
        return;
      }
      if (deadlineNum > 0) {
        deadlineSeconds = Math.round(deadlineNum * 3600);
        if (deadlineSeconds < 60) {
          setError("Expiration must be at least 1 minute (0.02 hours) or left blank.");
          return;
        }
      }
    }

    const waterfallCap = mode === "Waterfall" ? toStroops(wfCap) : 0n;
    const minStroops = cleanMin !== "" ? toStroops(cleanMin) : 0n;
    const deadlineTs =
      deadlineSeconds > 0
        ? Math.floor(Date.now() / 1000) + deadlineSeconds
        : 0;

    setSubmitting(true);
    setStatusMsg(
      walletMode === "demo"
        ? "Signing and publishing with Demo Wallet on Stellar Testnet..."
        : "Confirm transaction in your Freighter / Varial wallet..."
    );

    try {
      const res = await createRouteOnChain({
        owner: address,
        token: tokenSac,
        mode,
        shares,
        waterfallPrimary: mode === "Waterfall" ? wfPrimary.trim() : undefined,
        waterfallCap: mode === "Waterfall" ? waterfallCap : undefined,
        minAmount: minStroops,
        deadlineTs,
        signXdr,
      });

      const labels: Record<string, string> = {};
      if (mode === "Waterfall" && wfPrimary.trim()) {
        labels[wfPrimary.trim()] = "Priority 1";
      }
      rows.forEach((r) => {
        if (r.label.trim() && r.address.trim()) {
          labels[r.address.trim()] = r.label.trim();
        }
      });

      saveLocalRouteMeta(res.muxId, {
        title: title.trim() || `${mode} #${res.muxId}`,
        labels,
      });

      router.push(shareRouteHref(res.muxId, res.txHash));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create split");
    } finally {
      setSubmitting(false);
      setStatusMsg(null);
    }
  };

  return (
    <div className="space-y-8 pb-12">
      <div>
        <h1 className="font-serif text-4xl font-normal tracking-[-0.03em] text-white">
          Create split
        </h1>
        <p className="mt-2 text-sm text-secondary">
          Set who gets paid and deploy one free, memo-less smart payment address
        </p>
      </div>

      <form
        noValidate
        onSubmit={handleSubmit}
        className="grid items-start gap-6 lg:grid-cols-12"
      >
        {/* Left: Structured Form */}
        <div className="space-y-6 rounded-2xl border border-white/[0.08] bg-surface p-6 lg:col-span-7">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="split-name"
                className="block text-xs font-medium text-secondary"
              >
                Split name
              </label>
              <input
                id="split-name"
                type="text"
                placeholder="Studio Revenue Split"
                value={title}
                onChange={(e) => {
                  clearErr();
                  setTitle(e.target.value);
                }}
                className="mt-2 h-10 w-full rounded-lg border border-white/10 bg-paper px-3 text-sm text-white placeholder:text-muted focus:border-white focus:outline-none"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-secondary">
                Currency
              </span>
              <div className="mt-2 grid h-10 grid-cols-2 gap-1 rounded-lg border border-white/10 bg-paper p-1">
                {ASSET_OPTIONS.map((a) => (
                  <button
                    type="button"
                    key={a.sacId}
                    onClick={() => {
                      clearErr();
                      setTokenSac(a.sacId);
                    }}
                    className={`rounded-md font-mono text-xs font-medium transition-colors duration-150 ${
                      tokenSac === a.sacId
                        ? "bg-elevated text-white"
                        : "text-muted hover:text-white"
                    }`}
                  >
                    {a.code}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-secondary">
              Payout rule
            </span>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  clearErr();
                  setMode("Split");
                }}
                className={`rounded-xl border p-4 text-left transition-colors duration-150 ${
                  mode === "Split"
                    ? "border-white/35 bg-elevated"
                    : "border-white/[0.08] bg-paper hover:border-white/20"
                }`}
              >
                <div className="text-sm font-medium text-white">
                  Percentage split
                </div>
                <div className="mt-1 text-xs text-secondary">
                  Divide every payment by fixed shares
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  clearErr();
                  setMode("Waterfall");
                }}
                className={`rounded-xl border p-4 text-left transition-colors duration-150 ${
                  mode === "Waterfall"
                    ? "border-white/35 bg-elevated"
                    : "border-white/[0.08] bg-paper hover:border-white/20"
                }`}
              >
                <div className="text-sm font-medium text-white">Waterfall</div>
                <div className="mt-1 text-xs text-secondary">
                  Pay Priority 1 to a cap, then split overflow
                </div>
              </button>
            </div>
          </div>

          {mode === "Waterfall" && (
            <div className="rounded-xl border border-white/[0.08] bg-paper p-4">
              <div className="text-xs font-medium text-white">
                Priority 1 — paid first until cap is met
              </div>
              <div className="mt-3 grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="wf-primary"
                    className="block text-xs text-secondary"
                  >
                    Primary wallet address
                  </label>
                  <input
                    id="wf-primary"
                    type="text"
                    placeholder="G... or C..."
                    value={wfPrimary}
                    onChange={(e) => {
                      clearErr();
                      setWfPrimary(e.target.value);
                    }}
                    className="mt-2 h-10 w-full rounded-lg border border-white/10 bg-surface px-3 font-mono text-xs text-white placeholder:text-muted focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="wf-cap"
                    className="block text-xs text-secondary"
                  >
                    Cap ({assetCode})
                  </label>
                  <input
                    id="wf-cap"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="50"
                    value={wfCap}
                    onChange={(e) => {
                      clearErr();
                      if (Number(e.target.value) >= 0 || e.target.value === "") {
                        setWfCap(e.target.value);
                      }
                    }}
                    className="mt-2 h-10 w-full rounded-lg border border-white/10 bg-surface px-3 text-right font-mono text-xs font-medium tabular-nums text-white focus:border-white focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-secondary">
                {mode === "Waterfall" ? "Overflow recipients" : "Recipients"}
              </span>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={splitEqually}
                  className="text-xs font-medium text-white transition-colors hover:text-white/75"
                >
                  Split equally
                </button>
                <button
                  type="button"
                  onClick={fillDemo}
                  className="text-xs text-muted transition-colors hover:text-white"
                >
                  Fill example
                </button>
              </div>
            </div>

            <div className="mt-3 space-y-2">
              {rows.map((row, idx) => (
                <div
                  key={idx}
                  className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-paper px-4 py-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <input
                      type="text"
                      placeholder="Label"
                      value={row.label}
                      onChange={(e) =>
                        updateRow(idx, { label: e.target.value })
                      }
                      className="w-full bg-transparent text-xs font-medium text-white placeholder:text-muted focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Stellar address (G... or C...)"
                      value={row.address}
                      onChange={(e) =>
                        updateRow(idx, { address: e.target.value })
                      }
                      className="w-full bg-transparent font-mono text-xs text-secondary placeholder:text-muted focus:text-white focus:outline-none"
                    />
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <div className="flex h-9 items-center rounded-lg border border-white/10 bg-surface px-3 focus-within:border-white">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={row.pct}
                        onChange={(e) => {
                          if (
                            Number(e.target.value) >= 0 ||
                            e.target.value === ""
                          ) {
                            updateRow(idx, { pct: e.target.value });
                          }
                        }}
                        aria-label="Share percentage"
                        className="w-12 bg-transparent text-right font-mono text-sm font-medium tabular-nums text-white focus:outline-none"
                      />
                      <span className="ml-1 font-mono text-xs text-muted">
                        %
                      </span>
                    </div>
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRecipient(idx)}
                        aria-label="Remove recipient"
                        className="rounded-lg p-2 text-muted transition-colors hover:bg-white/[0.06] hover:text-white"
                      >
                        <X strokeWidth={1.5} className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between">
              <button
                type="button"
                onClick={addRecipient}
                disabled={rows.length >= 10}
                className="craft-btn inline-flex h-9 items-center gap-2 rounded-lg border border-white/10 bg-paper px-3 text-xs font-medium text-white hover:border-white/25 disabled:opacity-40"
              >
                <Plus strokeWidth={1.5} className="h-4 w-4 text-secondary" />
                Add recipient
              </button>

              <span
                className={`inline-flex items-center gap-1.5 font-mono text-xs tabular-nums ${
                  is100 ? "text-white" : "text-amber-300"
                }`}
              >
                {is100 && <Check strokeWidth={1.5} className="h-4 w-4" />}
                {totalPct.toFixed(totalPct % 1 === 0 ? 0 : 2)}% allocated
              </span>
            </div>
          </div>

          <div className="border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={() => setShowGuards(!showGuards)}
              className="flex w-full items-center justify-between text-xs font-medium text-secondary transition-colors hover:text-white"
            >
              <span>Optional guards (minimum payment, expiration)</span>
              <ChevronRight
                strokeWidth={1.5}
                className={`h-4 w-4 transition-transform duration-150 ${
                  showGuards ? "rotate-90" : ""
                }`}
              />
            </button>
            {showGuards && (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="min-payment"
                    className="block text-xs text-secondary"
                  >
                    Minimum payment ({assetCode})
                  </label>
                  <input
                    id="min-payment"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="0"
                    value={minAmount}
                    onChange={(e) => {
                      clearErr();
                      if (Number(e.target.value) >= 0 || e.target.value === "") {
                        setMinAmount(e.target.value);
                      }
                    }}
                    className="mt-2 h-10 w-full rounded-lg border border-white/10 bg-paper px-3 font-mono text-xs tabular-nums text-white placeholder:text-muted focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="deadline-hours"
                    className="block text-xs text-secondary"
                  >
                    Expires in (hours)
                  </label>
                  <input
                    id="deadline-hours"
                    type="number"
                    min="0"
                    max="87600"
                    step="any"
                    placeholder="No expiration"
                    value={deadlineHours}
                    onChange={(e) => {
                      clearErr();
                      if (Number(e.target.value) >= 0 || e.target.value === "") {
                        setDeadlineHours(e.target.value);
                      }
                    }}
                    className="mt-2 h-10 w-full rounded-lg border border-white/10 bg-paper px-3 font-mono text-xs tabular-nums text-white placeholder:text-muted focus:border-white focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-stellar-alert/35 bg-stellar-alert/10 px-4 py-3 text-xs text-red-200"
            >
              {error}
            </div>
          )}

          {statusMsg && (
            <div className="rounded-xl border border-white/[0.08] bg-paper px-4 py-3 text-xs text-secondary">
              {statusMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || (!!address && !is100)}
            className="craft-btn flex h-12 w-full items-center justify-center rounded-full bg-white text-sm font-medium text-black hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {submitting
              ? "Publishing to Stellar Testnet"
              : !address
              ? "Connect wallet to create"
              : "Create payment link"}
          </button>
        </div>

        {/* Right: Payout Breakdown */}
        <aside className="rounded-2xl border border-white/[0.08] bg-surface p-6 lg:sticky lg:top-8 lg:col-span-5">
          {title.trim() && (
            <div className="mb-4 font-serif text-xl font-normal tracking-[-0.02em] text-white">
              {title.trim()}
            </div>
          )}

          <div className="flex items-center justify-between text-xs text-secondary">
            <span>Sample inflow</span>
            <div className="flex gap-2">
              {[100, 1000].map((v) => (
                <button
                  type="button"
                  key={v}
                  onClick={() => setPreviewSample(v)}
                  className={`rounded-lg border px-3 py-1 font-mono text-xs tabular-nums transition-colors duration-150 ${
                    previewSample === v
                      ? "border-white bg-white font-medium text-black"
                      : "border-white/10 bg-paper text-secondary hover:text-white"
                  }`}
                >
                  {v} {assetCode}
                </button>
              ))}
            </div>
          </div>

          {/* Allocation bar */}
          <div className="mt-4 flex h-2 w-full overflow-hidden rounded-full bg-paper">
            {mode === "Waterfall" && previewSampleStroops > 0n ? (
              <>
                <div
                  style={{
                    width: `${
                      Number((previewPrimaryStroops * 10_000n) / previewSampleStroops) / 100
                    }%`,
                  }}
                  className="bg-white"
                />
                {rows.map((_, i) => (
                  <div
                    key={i}
                    style={{
                      width: `${Math.max(
                        0,
                        Number(((previewRowStroops[i] ?? 0n) * 10_000n) / previewSampleStroops) / 100
                      )}%`,
                    }}
                    className={BAR_COLORS[(i + 1) % BAR_COLORS.length]}
                  />
                ))}
              </>
            ) : (
              rows.map((_, i) => (
                <div
                  key={i}
                  style={{ width: `${(rowBps[i] ?? 0) / 100}%` }}
                  className={BAR_COLORS[i % BAR_COLORS.length]}
                />
              ))
            )}
          </div>

          <div className="mt-4 divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {mode === "Waterfall" && (
              <div className="flex items-center justify-between py-3 text-sm">
                <div className="min-w-0 pr-3">
                  <div className="truncate font-medium text-white">
                    Priority 1 (Cap {fromStroops(wfCapStroops)} {assetCode})
                  </div>
                  <div className="font-mono text-xs text-muted">
                    {wfPrimary ? shortAddr(wfPrimary) : "Address pending"}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="text-sm font-medium text-white">
                    {fromStroops(previewPrimaryStroops)} {assetCode}
                  </div>
                  <div className="text-xs text-secondary">Paid first</div>
                </div>
              </div>
            )}

            {rows.map((r, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-3 text-sm"
              >
                <div className="min-w-0 pr-3">
                  <div className="truncate font-medium text-white">
                    {r.label || `Recipient ${i + 1}`}
                  </div>
                  <div className="font-mono text-xs text-muted">
                    {r.address ? shortAddr(r.address) : "Address pending"}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="text-sm font-medium text-white">
                    {fromStroops(previewRowStroops[i] ?? 0n)} {assetCode}
                  </div>
                  <div className="text-xs text-muted">
                    {(rowBps[i] ?? 0) / 100}%
                    {mode === "Waterfall" ? " of overflow" : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 space-y-2 text-xs text-secondary">
            <div className="flex justify-between">
              <span>Pinned currency</span>
              <span className="font-mono font-medium text-white">
                {assetCode}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Deposit address</span>
              <span className="text-white">Smart address (no memo)</span>
            </div>
            <div className="flex justify-between">
              <span>Unready wallet fallback</span>
              <span className="text-white">Held safely in contract</span>
            </div>
          </div>
        </aside>
      </form>
    </div>
  );
}

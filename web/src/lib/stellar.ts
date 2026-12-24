import {
  Address,
  Contract,
  Networks,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

export const STELLAR_NETWORK = (
  process.env.NEXT_PUBLIC_STELLAR_NETWORK || "TESTNET"
).toUpperCase();

export const IS_TESTNET = STELLAR_NETWORK === "TESTNET";

export const IS_STATIC_EXPORT =
  process.env.NEXT_PUBLIC_STATIC_EXPORT === "1";

export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";

export function payRouteHref(muxId: number | string): string {
  return IS_STATIC_EXPORT ? `/pay?id=${muxId}` : `/pay/${muxId}`;
}

export function shareRouteHref(muxId: number | string, tx?: string): string {
  if (IS_STATIC_EXPORT) {
    return tx ? `/share?id=${muxId}&tx=${encodeURIComponent(tx)}` : `/share?id=${muxId}`;
  }
  return tx ? `/share/${muxId}?tx=${encodeURIComponent(tx)}` : `/share/${muxId}`;
}

export const NETWORK_PASSPHRASE = (() => {
  if (STELLAR_NETWORK === "TESTNET") return Networks.TESTNET;
  if (STELLAR_NETWORK === "PUBLIC" || STELLAR_NETWORK === "MAINNET") {
    return Networks.PUBLIC;
  }
  throw new Error(`Unsupported NEXT_PUBLIC_STELLAR_NETWORK: ${STELLAR_NETWORK}`);
})();

export const RPC_URL =
  process.env.NEXT_PUBLIC_STELLAR_RPC_URL ||
  "https://soroban-testnet.stellar.org";

export const CONTRACT_ID =
  process.env.NEXT_PUBLIC_MUXROUTE_CONTRACT_ID ||
  (IS_TESTNET ? "CCA634SMJFPZ2WXTK2CFH2MHK6R4BIY4MPV5WFGHXNRB7H2CE3E62IGQ" : "");

export const XLM_SAC_ID =
  process.env.NEXT_PUBLIC_XLM_SAC_ID ||
  "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";

export const USDC_SAC_ID =
  process.env.NEXT_PUBLIC_USDC_SAC_ID ||
  "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";

export const ASSET_OPTIONS = [
  { code: "XLM", label: "XLM (Stellar Testnet)", sacId: XLM_SAC_ID, decimals: 7 },
  { code: "USDC", label: "USDC (Testnet SAC)", sacId: USDC_SAC_ID, decimals: 7 },
] as const;

export function isAllowlistedAsset(tokenAddress: string): boolean {
  return tokenAddress === XLM_SAC_ID || tokenAddress === USDC_SAC_ID;
}

export function assetCodeForToken(tokenAddress: string): string {
  if (tokenAddress === XLM_SAC_ID) return "XLM";
  if (tokenAddress === USDC_SAC_ID) return "USDC";
  return `${tokenAddress.slice(0, 4)}...${tokenAddress.slice(-4)}`;
}

export function getRpcServer() {
  return new rpc.Server(RPC_URL);
}

/**
 * Encodes a Protocol 30 CAP-84 muxed contract address (W...) from (contractId, muxId).
 * Falls back cleanly if an older runtime lacks StrKey.encodeMuxedContract.
 */
export function encodeMuxedContractAddress(
  contractId: string,
  muxId: bigint | number | string
): string {
  const idBig = BigInt(muxId);
  if (idBig < 0n || idBig > 0xffffffffffffffffn) {
    throw new RangeError("muxId must fit in u64 (0..=2^64-1)");
  }
  const rawContract = Buffer.from(StrKey.decodeContract(contractId));
  const idBuf = Buffer.alloc(8);
  idBuf.writeBigUInt64BE(idBig, 0);
  const payload = Buffer.concat([rawContract, idBuf]);

  const strKeyAny = StrKey as unknown as Record<
    string,
    ((b: Uint8Array) => string) | undefined
  >;
  if (typeof strKeyAny.encodeMuxedContract === "function") {
    return strKeyAny.encodeMuxedContract(payload);
  }
  // CAP-84 / SEP-23 Strkey version byte for 'W' muxed contract address = 22 << 3 (176 = 0xb0)
  return encodeStrKeyRaw(22 << 3, payload);
}

/**
 * Builds an xdr.ScVal representing a CAP-84 SC_ADDRESS_TYPE_MUXED_CONTRACT (W...) destination.
 * Fails closed instead of falling back to plain C... so funds are never stranded without to_muxed_id.
 */
export function muxedContractScVal(
  contractId: string,
  muxId: bigint | number | string
): xdr.ScVal {
  const wAddr = encodeMuxedContractAddress(contractId, muxId);
  try {
    return Address.fromString(wAddr).toScVal();
  } catch {
    const rawContract = Buffer.from(StrKey.decodeContract(contractId));
    const scAddrAny = xdr.ScAddress as unknown as Record<string, unknown>;
    if (typeof scAddrAny.scAddressTypeMuxedContract === "function") {
      const fn = scAddrAny.scAddressTypeMuxedContract as (
        v: unknown
      ) => xdr.ScAddress;
      const muxedCtor = (
        xdr as unknown as Record<string, new (args: unknown) => unknown>
      ).MuxedContract;
      const contractIdCtor = (
        xdr as unknown as Record<string, new (v: Buffer) => unknown>
      ).ContractId;
      if (muxedCtor) {
        const muxed = new muxedCtor({
          contractId: contractIdCtor ? new contractIdCtor(rawContract) : rawContract,
          id: BigInt(muxId),
        });
        return xdr.ScVal.scvAddress(fn(muxed));
      }
    }
    throw new Error("Failed to build CAP-84 MuxedContract ScVal");
  }
}

function encodeStrKeyRaw(versionByte: number, payload: Buffer): string {
  const versioned = Buffer.concat([Buffer.from([versionByte]), payload]);
  const crc = crc16xmodem(versioned);
  const checksum = Buffer.alloc(2);
  checksum.writeUInt16LE(crc, 0);
  return base32Encode(Buffer.concat([versioned, checksum]));
}

function crc16xmodem(buf: Buffer): number {
  let crc = 0x0000;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i] << 8;
    for (let j = 0; j < 8; j++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

function base32Encode(buf: Buffer): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  let out = "";
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += alphabet[(value << (5 - bits)) & 31];
  }
  return out;
}

const AMOUNT_RE = /^(?:\d+(?:\.\d{0,7})?|\.\d{1,7})$/;
const MAX_I128 = (1n << 127n) - 1n;

export function isValidAmountInput(amountStr: string): boolean {
  const clean = amountStr.trim();
  if (!AMOUNT_RE.test(clean)) return false;
  return toStroops(clean) <= MAX_I128;
}

export function toStroops(amountStr: string): bigint {
  const clean = amountStr.trim();
  if (!AMOUNT_RE.test(clean)) return 0n;
  const [wholeRaw, frac = ""] = clean.split(".");
  const whole = wholeRaw || "0";
  const padded = (frac + "0000000").slice(0, 7);
  return BigInt(whole) * 10_000_000n + BigInt(padded);
}

/**
 * Exact BigInt share math matching contracts/mux_route/src/lib.rs:
 * floor(amount * bps / 10_000) with remainder dust assigned to index 0
 * strictly when bps sum to 10_000 (prevents inflated/negative previews while editing).
 */
export function computeSplitStroops(
  amountStroops: bigint,
  bpsList: number[]
): bigint[] {
  if (amountStroops <= 0n || bpsList.length === 0) {
    return bpsList.map(() => 0n);
  }
  const payouts = bpsList.map((bps) =>
    bps > 0 ? (amountStroops * BigInt(bps)) / 10_000n : 0n
  );
  const bpsSum = bpsList.reduce((acc, b) => acc + (b > 0 ? b : 0), 0);
  if (bpsSum === 10_000) {
    const allocated = payouts.reduce((acc, v) => acc + v, 0n);
    const dust = amountStroops - allocated;
    if (dust > 0n) payouts[0] += dust;
  }
  return payouts;
}

export function computeWaterfallStroops(
  amountStroops: bigint,
  remainingCapStroops: bigint,
  overflowBps: number[]
): { primary: bigint; overflow: bigint[] } {
  if (amountStroops <= 0n) {
    return { primary: 0n, overflow: overflowBps.map(() => 0n) };
  }
  const cap = remainingCapStroops > 0n ? remainingCapStroops : 0n;
  const primary = amountStroops < cap ? amountStroops : cap;
  const overflowPool = amountStroops - primary;
  return {
    primary,
    overflow: computeSplitStroops(overflowPool, overflowBps),
  };
}

export function fromStroops(stroops: bigint | string | number): string {
  const v = BigInt(stroops);
  const neg = v < 0n ? "-" : "";
  const abs = v < 0n ? -v : v;
  const whole = abs / 10_000_000n;
  const frac = (abs % 10_000_000n).toString().padStart(7, "0").replace(/0+$/, "");
  if (!frac) return `${neg}${whole.toString()}.00`;
  const shown = frac.length < 2 ? frac.padEnd(2, "0") : frac;
  return `${neg}${whole.toString()}.${shown}`;
}

export interface ParsedShare {
  recipient: string;
  bps: number;
}

export interface ParsedRoute {
  id: number;
  owner: string;
  token: string;
  kind:
    | { type: "Split"; shares: ParsedShare[] }
    | {
        type: "Waterfall";
        primary: string;
        cap: bigint;
        paid: bigint;
        overflow: ParsedShare[];
      };
  minAmount: bigint;
  deadlineTs: number;
  createdLedger: number;
  totalRouted: bigint;
  wAddress: string;
}

export interface LocalRouteMeta {
  title: string;
  labels: Record<string, string>;
}

export function saveLocalRouteMeta(muxId: number, meta: LocalRouteMeta) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`muxroute_meta_${muxId}`, JSON.stringify(meta));
  } catch {
    // ignore storage errors
  }
}

export function loadLocalRouteMeta(muxId: number): LocalRouteMeta | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(`muxroute_meta_${muxId}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.title !== "string") return null;
    const labels: Record<string, string> = {};
    if (obj.labels && typeof obj.labels === "object") {
      for (const [k, v] of Object.entries(obj.labels as Record<string, unknown>)) {
        if (typeof v === "string") labels[k] = v;
      }
    }
    return { title: obj.title, labels };
  } catch {
    return null;
  }
}

const READ_SOURCE =
  "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

async function simulateRead(
  method: string,
  args: xdr.ScVal[],
  allowRouteNotFound = false
): Promise<xdr.ScVal | null> {
  if (!CONTRACT_ID) {
    throw new Error("Refract contract ID is not configured.");
  }
  const server = getRpcServer();
  const contract = new Contract(CONTRACT_ID);
  const dummyAccount = {
    accountId: () => READ_SOURCE,
    sequenceNumber: () => "0",
    incrementSequenceNumber: () => {},
  };
  const tx = new TransactionBuilder(dummyAccount as never, {
    fee: "100",
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    if (allowRouteNotFound && /Error\(Contract,\s*#7\)/.test(sim.error || "")) {
      return null;
    }
    throw formatContractError(new Error(sim.error || "Stellar RPC simulation failed"));
  }
  if (!sim.result) {
    throw new Error("Stellar RPC returned an empty simulation result.");
  }
  return sim.result.retval;
}

export async function fetchRouteCount(): Promise<number> {
  const retval = await simulateRead("get_route_count", []);
  if (!retval) return 0;
  return Number(scValToNative(retval));
}

export async function fetchRoute(muxId: number): Promise<ParsedRoute | null> {
  const retval = await simulateRead(
    "get_route",
    [nativeToScVal(BigInt(muxId), { type: "u64" })],
    true
  );
  if (!retval) return null;
  const raw = scValToNative(retval) as Record<string, unknown>;
  const kindTuple = raw.kind as [string, unknown];
  let kind: ParsedRoute["kind"];

  if (kindTuple[0] === "Split") {
    const shares = (kindTuple[1] as Array<{ recipient: string; bps: number }>).map(
      (s) => ({ recipient: String(s.recipient), bps: Number(s.bps) })
    );
    kind = { type: "Split", shares };
  } else {
    const wf = kindTuple[1] as {
      primary: string;
      cap: bigint;
      paid: bigint;
      overflow: Array<{ recipient: string; bps: number }>;
    };
    kind = {
      type: "Waterfall",
      primary: String(wf.primary),
      cap: BigInt(wf.cap),
      paid: BigInt(wf.paid),
      overflow: wf.overflow.map((s) => ({
        recipient: String(s.recipient),
        bps: Number(s.bps),
      })),
    };
  }

  return {
    id: Number(raw.id),
    owner: String(raw.owner),
    token: String(raw.token),
    kind,
    minAmount: BigInt(raw.min_amount as bigint),
    deadlineTs: Number(raw.deadline_ts),
    createdLedger: Number(raw.created_ledger),
    totalRouted: BigInt(raw.total_routed as bigint),
    wAddress: encodeMuxedContractAddress(CONTRACT_ID, muxId),
  };
}

export async function fetchClaimable(
  recipient: string,
  token: string
): Promise<bigint> {
  const retval = await simulateRead("get_claimable", [
    new Address(recipient).toScVal(),
    new Address(token).toScVal(),
  ]);
  if (!retval) return 0n;
  return BigInt(scValToNative(retval));
}

const CONTRACT_ERRORS: Record<number, string> = {
  1: "Invalid recipients list (must be 1 to 10 recipients).",
  2: "Recipient percentages must add up to 100%.",
  3: "Duplicate recipient address found.",
  4: "Cannot list the Refract contract itself as a recipient.",
  5: "Payment amount must be greater than zero.",
  6: "Waterfall cap must be greater than zero.",
  7: "Route not found on-chain.",
  8: "Payment is below this route's minimum amount.",
  9: "This route's deadline has expired.",
  10: "Direct W-address sweeps are currently paused.",
  11: "Verification signature expired. Try again.",
  12: "Deposit occurred before or on the route creation ledger.",
  13: "Deposit is older than the 30-day sweep window.",
  14: "This deposit was already distributed or refunded.",
  15: "Insufficient unallocated contract balance to sweep.",
  16: "No claimable fallback balance available for this wallet.",
  17: "Arithmetic overflow during payout calculation.",
  18: "Invalid CAP-84 W-address.",
  19: "Cannot refund as stray: this W-address ID already belongs to an active route for this asset.",
  20: "Token transfer received less than expected (fee-on-transfer tokens are not supported).",
};

function formatContractError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(/Error\(Contract,\s*#(\d+)\)/);
  if (match) {
    const code = Number(match[1]);
    if (CONTRACT_ERRORS[code]) {
      return new Error(`${CONTRACT_ERRORS[code]} (Contract #${code})`);
    }
  }
  return err instanceof Error ? err : new Error(msg);
}

async function submitContractCall(
  sourceAddress: string,
  signXdr: (xdr: string) => Promise<string>,
  targetContractId: string,
  method: string,
  args: xdr.ScVal[],
  onSigned?: () => void
): Promise<{ txHash: string; returnVal: unknown }> {
  const server = getRpcServer();
  const account = await server.getAccount(sourceAddress);
  const contract = new Contract(targetContractId);

  const tx = new TransactionBuilder(account, {
    fee: "100000",
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(60)
    .build();

  let prepared;
  try {
    prepared = await server.prepareTransaction(tx);
  } catch (err) {
    throw formatContractError(err);
  }
  const signedXdr = await signXdr(prepared.toXDR());
  onSigned?.();
  const signedTx = TransactionBuilder.fromXDR(signedXdr, NETWORK_PASSPHRASE);

  const sendRes = await server.sendTransaction(signedTx);
  if (sendRes.status === "ERROR") {
    throw new Error(
      `Transaction rejected: ${JSON.stringify(sendRes.errorResult)}`
    );
  }
  if (sendRes.status === "TRY_AGAIN_LATER") {
    throw new Error("Stellar RPC is busy (TRY_AGAIN_LATER). Please retry.");
  }
  if (sendRes.status === "DUPLICATE") {
    throw new Error(
      `This transaction was already submitted (hash: ${sendRes.hash}). Check Stellar Expert before retrying.`
    );
  }

  const hash = sendRes.hash;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    let txRes;
    try {
      txRes = await server.getTransaction(hash);
    } catch {
      // Retry on transient RPC poll blips so submitted txs are not falsely flagged as failed.
      continue;
    }
    if (txRes.status === "SUCCESS") {
      const returnVal = txRes.returnValue
        ? scValToNative(txRes.returnValue)
        : null;
      return { txHash: hash, returnVal };
    }
    if (txRes.status === "FAILED") {
      throw formatContractError(
        new Error(`Transaction failed on-chain (hash: ${hash})`)
      );
    }
  }
  throw new Error(
    `Transaction ${hash} is still pending confirmation. Check Stellar Expert before retrying.`
  );
}

interface AttestationPayload {
  eventIndex: number;
  txLedger: number;
  txTimestamp: number;
  from: string;
  amount: string;
  expiryTs: number;
  sigHex: string;
}

async function fetchAttestation(
  body: Record<string, unknown>,
  fallbackError: string
): Promise<AttestationPayload> {
  const res = await fetch(`${BASE_PATH}/api/verify-muxed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new Error(`${fallbackError} (HTTP ${res.status})`);
  }
  if (!res.ok) {
    throw new Error(
      typeof data.error === "string" ? data.error : fallbackError
    );
  }
  if (
    !Number.isInteger(data.eventIndex) ||
    !Number.isInteger(data.txLedger) ||
    !Number.isInteger(data.txTimestamp) ||
    !Number.isInteger(data.expiryTs) ||
    typeof data.from !== "string" ||
    typeof data.amount !== "string" ||
    !/^\d+$/.test(data.amount) ||
    typeof data.sigHex !== "string" ||
    !/^[0-9a-f]{128}$/i.test(data.sigHex)
  ) {
    throw new Error("Malformed attestation response from verifier");
  }
  return data as unknown as AttestationPayload;
}

function buildSharesScVal(shares: ParsedShare[]): xdr.ScVal {
  return xdr.ScVal.scvVec(
    shares.map((s) =>
      xdr.ScVal.scvMap([
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol("bps"),
          val: nativeToScVal(s.bps, { type: "u32" }),
        }),
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol("recipient"),
          val: new Address(s.recipient).toScVal(),
        }),
      ])
    )
  );
}

export async function createRouteOnChain(params: {
  owner: string;
  token: string;
  mode: "Split" | "Waterfall";
  shares: ParsedShare[];
  waterfallPrimary?: string;
  waterfallCap?: bigint;
  minAmount: bigint;
  deadlineTs: number;
  signXdr: (xdr: string) => Promise<string>;
}) {
  if (!CONTRACT_ID) {
    throw new Error("Contract ID not configured in environment.");
  }

  let kindScVal: xdr.ScVal;
  if (params.mode === "Split") {
    kindScVal = xdr.ScVal.scvVec([
      xdr.ScVal.scvSymbol("Split"),
      buildSharesScVal(params.shares),
    ]);
  } else {
    if (!params.waterfallPrimary || !params.waterfallCap) {
      throw new Error("Waterfall requires a primary recipient and cap.");
    }
    const wfStruct = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("cap"),
        val: nativeToScVal(params.waterfallCap, { type: "i128" }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("overflow"),
        val: buildSharesScVal(params.shares),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("paid"),
        val: nativeToScVal(0n, { type: "i128" }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("primary"),
        val: new Address(params.waterfallPrimary).toScVal(),
      }),
    ]);
    kindScVal = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Waterfall"), wfStruct]);
  }

  const res = await submitContractCall(
    params.owner,
    params.signXdr,
    CONTRACT_ID,
    "create_route",
    [
      new Address(params.owner).toScVal(),
      new Address(params.token).toScVal(),
      kindScVal,
      nativeToScVal(params.minAmount, { type: "i128" }),
      nativeToScVal(BigInt(params.deadlineTs), { type: "u64" }),
    ]
  );

  if (res.returnVal === null || res.returnVal === undefined) {
    throw new Error(
      `Route created (tx ${res.txHash}) but RPC omitted the returned route ID. Open My Splits to view it.`
    );
  }
  const muxId = Number(res.returnVal);
  if (!Number.isSafeInteger(muxId) || muxId <= 0) {
    throw new Error(`Unexpected route ID returned from contract: ${String(res.returnVal)}`);
  }
  return {
    muxId,
    txHash: res.txHash,
    wAddress: encodeMuxedContractAddress(CONTRACT_ID, muxId),
  };
}

export async function depositAndRouteOnChain(params: {
  from: string;
  muxId: number;
  amount: bigint;
  signXdr: (xdr: string) => Promise<string>;
  onSigned?: () => void;
}) {
  // Uses native Protocol 30 CAP-84 MuxedAddress (W...) parsed on-chain via deposit_to_muxed.
  return submitContractCall(
    params.from,
    params.signXdr,
    CONTRACT_ID,
    "deposit_to_muxed",
    [
      new Address(params.from).toScVal(),
      muxedContractScVal(CONTRACT_ID, params.muxId),
      nativeToScVal(params.amount, { type: "i128" }),
    ],
    params.onSigned
  );
}

export async function refundStrayOnChain(params: {
  caller: string;
  txHash: string;
  muxId: bigint | number | string;
  token: string;
  signXdr: (xdr: string) => Promise<string>;
}) {
  const muxIdBig = BigInt(params.muxId);
  const data = await fetchAttestation(
    {
      mode: "stray",
      txHash: params.txHash,
      muxId: muxIdBig.toString(),
      token: params.token,
    },
    "Failed to verify stray W-address deposit"
  );

  return submitContractCall(
    params.caller,
    params.signXdr,
    CONTRACT_ID,
    "refund_stray",
    [
      xdr.ScVal.scvBytes(Buffer.from(params.txHash, "hex")),
      nativeToScVal(data.eventIndex, { type: "u32" }),
      nativeToScVal(data.txLedger, { type: "u32" }),
      new Address(params.token).toScVal(),
      nativeToScVal(muxIdBig, { type: "u64" }),
      new Address(data.from).toScVal(),
      nativeToScVal(BigInt(data.amount), { type: "i128" }),
      nativeToScVal(BigInt(data.expiryTs), { type: "u64" }),
      xdr.ScVal.scvBytes(Buffer.from(data.sigHex, "hex")),
    ]
  );
}

export interface OnChainPayoutEvent {
  kind: "routed" | "refunded" | "stray_refunded";
  muxId: string;
  from: string;
  token: string;
  amount: bigint;
  channel: string;
  txHash: string;
  ledger: number;
}

export async function fetchRecentPayouts(
  limit = 15
): Promise<OnChainPayoutEvent[]> {
  if (!CONTRACT_ID) return [];
  const server = getRpcServer();
  let startLedger: number;
  try {
    const health = (await server.getHealth()) as {
      oldestLedger?: number;
      latestLedger?: number;
    };
    const latest = health.latestLedger ?? (await server.getLatestLedger()).sequence;
    const oldest = health.oldestLedger ?? Math.max(1, latest - 10_000);
    // Scan up to ~100,000 ledgers (~5.5 days) bounded inside RPC retention so live payouts stay visible.
    startLedger = Math.max(oldest, latest - 100_000);
  } catch {
    const latest = await server.getLatestLedger();
    startLedger = Math.max(1, latest.sequence - 10_000);
  }

  const allEvents: rpc.Api.EventResponse[] = [];
  let cursor: string | undefined;

  // Soroban RPC scans ~10,000 ledgers per getEvents page and advances cursor even on empty slices.
  for (let page = 0; page < 14; page++) {
    const req: rpc.Api.GetEventsRequest = cursor
      ? {
          cursor,
          filters: [{ type: "contract", contractIds: [CONTRACT_ID] }],
          limit: 100,
        }
      : {
          startLedger,
          filters: [{ type: "contract", contractIds: [CONTRACT_ID] }],
          limit: 100,
        };
    const res = await server.getEvents(req);
    const batch = res.events || [];
    allEvents.push(...batch);
    if (!res.cursor || res.cursor === cursor) break;
    cursor = res.cursor;
  }

  const out: OnChainPayoutEvent[] = [];
  for (const ev of allEvents) {
    const txHash = (ev.txHash || "").toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(txHash)) continue;
    try {
      const topics = ev.topic.map((t) => scValToNative(t));
      const name = String(topics[0] || "");
      const muxId = topics[1] !== undefined && topics[1] !== null ? String(topics[1]) : "0";
      const val = scValToNative(ev.value) as Record<string, unknown>;
      if (!val || typeof val !== "object") continue;

      if (name === "payment_routed") {
        out.push({
          kind: "routed",
          muxId,
          from: String(val.from || ""),
          token: String(val.token || ""),
          amount: BigInt((val.amount as bigint) || 0n),
          channel: String(val.channel || "direct"),
          txHash,
          ledger: ev.ledger,
        });
      } else if (name === "payment_refunded") {
        out.push({
          kind: "refunded",
          muxId,
          from: String(val.from || ""),
          token: String(val.token || ""),
          amount: BigInt((val.amount as bigint) || 0n),
          channel: "refund",
          txHash,
          ledger: ev.ledger,
        });
      } else if (name === "stray_refunded") {
        out.push({
          kind: "stray_refunded",
          muxId,
          from: String(val.from || ""),
          token: String(val.token || ""),
          amount: BigInt((val.amount as bigint) || 0n),
          channel: "stray",
          txHash,
          ledger: ev.ledger,
        });
      }
    } catch {
      continue;
    }
  }
  return out.reverse().slice(0, limit);
}

export async function sendDirectMuxedOnChain(params: {
  from: string;
  token: string;
  muxId: number;
  amount: bigint;
  signXdr: (xdr: string) => Promise<string>;
}) {
  return submitContractCall(
    params.from,
    params.signXdr,
    params.token,
    "transfer",
    [
      new Address(params.from).toScVal(),
      muxedContractScVal(CONTRACT_ID, params.muxId),
      nativeToScVal(params.amount, { type: "i128" }),
    ]
  );
}

export async function sweepMuxedOnChain(params: {
  caller: string;
  txHash: string;
  muxId: number;
  signXdr: (xdr: string) => Promise<string>;
}) {
  const data = await fetchAttestation(
    { txHash: params.txHash, muxId: params.muxId },
    "Failed to verify direct W-address deposit"
  );

  return submitContractCall(
    params.caller,
    params.signXdr,
    CONTRACT_ID,
    "sweep_muxed",
    [
      xdr.ScVal.scvBytes(Buffer.from(params.txHash, "hex")),
      nativeToScVal(data.eventIndex, { type: "u32" }),
      nativeToScVal(data.txLedger, { type: "u32" }),
      nativeToScVal(BigInt(data.txTimestamp), { type: "u64" }),
      nativeToScVal(BigInt(params.muxId), { type: "u64" }),
      new Address(data.from).toScVal(),
      nativeToScVal(BigInt(data.amount), { type: "i128" }),
      nativeToScVal(BigInt(data.expiryTs), { type: "u64" }),
      xdr.ScVal.scvBytes(Buffer.from(data.sigHex, "hex")),
    ]
  );
}

export async function claimFallbackOnChain(params: {
  recipient: string;
  token: string;
  signXdr: (xdr: string) => Promise<string>;
}) {
  return submitContractCall(
    params.recipient,
    params.signXdr,
    CONTRACT_ID,
    "claim",
    [
      new Address(params.recipient).toScVal(),
      new Address(params.token).toScVal(),
    ]
  );
}

export function isValidTxHash(txHash: string): boolean {
  return /^[0-9a-f]{64}$/i.test(txHash.trim());
}

export function stellarExpertTxUrl(txHash: string) {
  const clean = txHash.trim();
  const net = IS_TESTNET ? "testnet" : "public";
  return `https://stellar.expert/explorer/${net}/tx/${encodeURIComponent(clean)}`;
}

export function stellarExpertContractUrl(contractId: string) {
  const clean = contractId.trim();
  const net = IS_TESTNET ? "testnet" : "public";
  return `https://stellar.expert/explorer/${net}/contract/${encodeURIComponent(clean)}`;
}

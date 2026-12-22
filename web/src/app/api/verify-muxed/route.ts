import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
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

const RPC_URL =
  process.env.NEXT_PUBLIC_STELLAR_RPC_URL ||
  "https://soroban-testnet.stellar.org";
const CONTRACT_ID = (process.env.NEXT_PUBLIC_MUXROUTE_CONTRACT_ID || "").trim();
const ATTESTER_SECRET_HEX = (process.env.ATTESTER_SECRET_HEX || "").trim();

const XLM_SAC_ID =
  process.env.NEXT_PUBLIC_XLM_SAC_ID ||
  "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const USDC_SAC_ID =
  process.env.NEXT_PUBLIC_USDC_SAC_ID ||
  "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";

// Strict Path B token allowlist: prevents fee-on-transfer solvency drains and arbitrary contract signing oracle abuse.
const ALLOWED_SAC_TOKENS = new Set<string>(
  [
    XLM_SAC_ID,
    USDC_SAC_ID,
    ...(process.env.EXTRA_ALLOWED_SAC_TOKENS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  ].filter((t) => StrKey.isValidContract(t))
);

function resolveNetworkPassphrase(): string {
  const net = (process.env.NEXT_PUBLIC_STELLAR_NETWORK || "TESTNET").toUpperCase();
  if (net === "TESTNET") return Networks.TESTNET;
  if (net === "PUBLIC" || net === "MAINNET") return Networks.PUBLIC;
  throw new Error(`Unsupported NEXT_PUBLIC_STELLAR_NETWORK: ${net}`);
}

const NETWORK_PASSPHRASE = resolveNetworkPassphrase();
const NETWORK_ID = crypto
  .createHash("sha256")
  .update(NETWORK_PASSPHRASE, "utf8")
  .digest();

const MAX_U64 = 0xffffffffffffffffn;
const MAX_I128 = (1n << 127n) - 1n;
const MAX_U32 = 0xffffffff;
const MAX_EVENT_CHECKS = 100;
const MAX_BODY_BYTES = 4_096;
const READ_SOURCE = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const TRUSTED_IP_HEADER = (process.env.TRUSTED_IP_HEADER || "").trim().toLowerCase();

// Bounded in-memory rate limit (30 req/min/IP + 300 req/min global) with TTL pruning.
// shortcut: per-instance Map resets on cold start; upgrade to Redis/Upstash for multi-instance production.
const RATE_LIMIT_MAX_KEYS = 2_000;
const rateMap = new Map<string, { count: number; resetAt: number }>();
let globalRate = { count: 0, resetAt: 0 };

function extractClientIp(req: NextRequest): string {
  if (TRUSTED_IP_HEADER) {
    const trusted = req.headers.get(TRUSTED_IP_HEADER)?.trim();
    if (trusted) {
      const parts = trusted.split(",").map((p) => p.trim()).filter(Boolean);
      if (parts.length > 0) return parts[parts.length - 1];
    }
  }
  if (process.env.VERCEL === "1") {
    const vercelIp = req.headers.get("x-vercel-forwarded-for")?.trim();
    if (vercelIp) {
      const parts = vercelIp.split(",").map((p) => p.trim()).filter(Boolean);
      if (parts.length > 0) return parts[parts.length - 1];
    }
  }
  return "local";
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  if (now > globalRate.resetAt) {
    globalRate = { count: 1, resetAt: now + 60_000 };
  } else {
    if (globalRate.count >= 300) return false;
    globalRate.count += 1;
  }

  if (rateMap.size >= 1_000) {
    for (const [k, v] of rateMap) {
      if (now > v.resetAt) rateMap.delete(k);
    }
    while (rateMap.size >= RATE_LIMIT_MAX_KEYS) {
      const oldestKey = rateMap.keys().next().value;
      if (!oldestKey) break;
      rateMap.delete(oldestKey);
    }
  }
  const entry = rateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    rateMap.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 30) return false;
  entry.count += 1;
  return true;
}

function ed25519SignRaw(seedHex: string, message32: Buffer): Buffer {
  const pkcs8Prefix = Buffer.from("302e020100300506032b657004220420", "hex");
  const seed = Buffer.from(seedHex, "hex");
  if (seed.length !== 32) {
    throw new Error("ATTESTER_SECRET_HEX must be 64 hex chars (32 bytes)");
  }
  const keyObj = crypto.createPrivateKey({
    key: Buffer.concat([pkcs8Prefix, seed]),
    format: "der",
    type: "pkcs8",
  });
  return crypto.sign(null, message32, keyObj);
}

function isValidStellarAddress(addr: string): boolean {
  return StrKey.isValidEd25519PublicKey(addr) || StrKey.isValidContract(addr);
}

function buildSweepDigest(params: {
  contractId: string;
  txHashHex: string;
  eventIndex: number;
  txLedger: number;
  txTimestamp: number;
  muxId: bigint;
  from: string;
  token: string;
  amount: bigint;
  expiryTs: number;
}): Buffer {
  const parts: Buffer[] = [];
  parts.push(Buffer.from("MUXROUTE_V1", "utf8"));
  parts.push(NETWORK_ID);
  parts.push(Buffer.from(new Address(params.contractId).toScVal().toXDR()));
  parts.push(Buffer.from(params.txHashHex, "hex"));

  const u32a = Buffer.alloc(4);
  u32a.writeUInt32BE(params.eventIndex, 0);
  parts.push(u32a);

  const u32b = Buffer.alloc(4);
  u32b.writeUInt32BE(params.txLedger, 0);
  parts.push(u32b);

  const u64a = Buffer.alloc(8);
  u64a.writeBigUInt64BE(BigInt(params.txTimestamp), 0);
  parts.push(u64a);

  const u64b = Buffer.alloc(8);
  u64b.writeBigUInt64BE(params.muxId, 0);
  parts.push(u64b);

  parts.push(Buffer.from(new Address(params.from).toScVal().toXDR()));
  parts.push(Buffer.from(new Address(params.token).toScVal().toXDR()));

  const amtBuf = Buffer.alloc(16);
  amtBuf.writeBigUInt64BE(params.amount >> 64n, 0);
  amtBuf.writeBigUInt64BE(params.amount & 0xffffffffffffffffn, 8);
  parts.push(amtBuf);

  const u64c = Buffer.alloc(8);
  u64c.writeBigUInt64BE(BigInt(params.expiryTs), 0);
  parts.push(u64c);

  return crypto.createHash("sha256").update(Buffer.concat(parts)).digest();
}

function buildStrayDigest(params: {
  contractId: string;
  txHashHex: string;
  eventIndex: number;
  txLedger: number;
  muxId: bigint;
  from: string;
  token: string;
  amount: bigint;
  expiryTs: number;
}): Buffer {
  const parts: Buffer[] = [];
  parts.push(Buffer.from("MUXROUTE_STRAY_V1", "utf8"));
  parts.push(NETWORK_ID);
  parts.push(Buffer.from(new Address(params.contractId).toScVal().toXDR()));
  parts.push(Buffer.from(params.txHashHex, "hex"));

  const u32a = Buffer.alloc(4);
  u32a.writeUInt32BE(params.eventIndex, 0);
  parts.push(u32a);

  const u32b = Buffer.alloc(4);
  u32b.writeUInt32BE(params.txLedger, 0);
  parts.push(u32b);

  const u64b = Buffer.alloc(8);
  u64b.writeBigUInt64BE(params.muxId, 0);
  parts.push(u64b);

  parts.push(Buffer.from(new Address(params.from).toScVal().toXDR()));
  parts.push(Buffer.from(new Address(params.token).toScVal().toXDR()));

  const amtBuf = Buffer.alloc(16);
  amtBuf.writeBigUInt64BE(params.amount >> 64n, 0);
  amtBuf.writeBigUInt64BE(params.amount & 0xffffffffffffffffn, 8);
  parts.push(amtBuf);

  const u64c = Buffer.alloc(8);
  u64c.writeBigUInt64BE(BigInt(params.expiryTs), 0);
  parts.push(u64c);

  return crypto.createHash("sha256").update(Buffer.concat(parts)).digest();
}

function dummyReadAccount() {
  return {
    accountId: () => READ_SOURCE,
    sequenceNumber: () => "0",
    incrementSequenceNumber: () => {},
  };
}

async function readOnChainRoute(server: rpc.Server, muxId: bigint) {
  const routeTx = new TransactionBuilder(dummyReadAccount() as never, {
    fee: "100",
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      new Contract(CONTRACT_ID).call(
        "get_route",
        nativeToScVal(muxId, { type: "u64" })
      )
    )
    .setTimeout(30)
    .build();

  const routeSim = await server.simulateTransaction(routeTx);
  if (rpc.Api.isSimulationError(routeSim)) {
    // Only treat explicit Contract #7 (RouteNotFound) as absent; fail closed on transient RPC errors.
    if (/Error\(Contract,\s*#7\)/.test(routeSim.error || "")) {
      return null;
    }
    throw new Error(`get_route simulation failed: ${routeSim.error}`);
  }
  if (!routeSim.result) {
    throw new Error("get_route returned empty result");
  }
  return scValToNative(routeSim.result.retval) as {
    token: string;
    created_ledger: number;
  };
}

async function isEventSweptOnChain(
  server: rpc.Server,
  txHashHex: string,
  token: string,
  eventIndex: number
): Promise<boolean> {
  const tx = new TransactionBuilder(dummyReadAccount() as never, {
    fee: "100",
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      new Contract(CONTRACT_ID).call(
        "is_event_swept",
        xdr.ScVal.scvBytes(Buffer.from(txHashHex, "hex")),
        new Address(token).toScVal(),
        nativeToScVal(eventIndex, { type: "u32" })
      )
    )
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim) || !sim.result) {
    throw new Error("is_event_swept simulation failed");
  }
  return Boolean(scValToNative(sim.result.retval));
}

function parseMuxId(raw: unknown, allowZero: boolean): bigint | null {
  if (typeof raw === "number") {
    if (!Number.isSafeInteger(raw) || raw < 0) return null;
    const b = BigInt(raw);
    return allowZero ? b : b > 0n ? b : null;
  }
  if (typeof raw === "string") {
    const clean = raw.trim();
    if (!/^\d+$/.test(clean)) return null;
    const b = BigInt(clean);
    if (b > MAX_U64) return null;
    return allowZero ? b : b > 0n ? b : null;
  }
  return null;
}

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  if (!checkRateLimit(ip)) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  if (
    !StrKey.isValidContract(CONTRACT_ID) ||
    !/^[0-9a-f]{64}$/i.test(ATTESTER_SECRET_HEX)
  ) {
    return NextResponse.json(
      { error: "Server attester not configured" },
      { status: 500 }
    );
  }

  const contentLength = Number(req.headers.get("content-length") || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request body too large" }, { status: 413 });
  }

  let body: {
    mode?: unknown;
    txHash?: unknown;
    muxId?: unknown;
    token?: unknown;
    eventIndex?: unknown;
  };
  try {
    const rawBody = await req.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "Request body too large" }, { status: 413 });
    }
    const parsed: unknown = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "JSON body must be an object" }, { status: 400 });
    }
    body = parsed as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const mode = body.mode === "stray" ? "stray" : "sweep";
  const txHash =
    typeof body.txHash === "string" ? body.txHash.trim().toLowerCase() : "";
  const muxId = parseMuxId(body.muxId, mode === "stray");
  if (!/^[0-9a-f]{64}$/.test(txHash) || muxId === null) {
    return NextResponse.json(
      { error: "Invalid txHash (64 hex chars) or muxId" },
      { status: 400 }
    );
  }

  const requestedEventIndex =
    typeof body.eventIndex === "number" &&
    Number.isInteger(body.eventIndex) &&
    body.eventIndex >= 0
      ? body.eventIndex
      : null;

  const server = new rpc.Server(RPC_URL);

  let txRes: rpc.Api.GetTransactionResponse;
  let route: { token: string; created_ledger: number } | null;
  try {
    txRes = await server.getTransaction(txHash);
    if (txRes.status !== "SUCCESS") {
      return NextResponse.json(
        { error: `Transaction is not SUCCESS (status: ${txRes.status})` },
        { status: 400 }
      );
    }
    route = await readOnChainRoute(server, muxId);
  } catch {
    return NextResponse.json(
      { error: "Stellar RPC request failed. Please retry." },
      { status: 502 }
    );
  }

  const txLedger = txRes.ledger;
  const txTimestamp = Number(txRes.createdAt);
  if (
    !Number.isInteger(txLedger) ||
    txLedger < 0 ||
    txLedger > MAX_U32 ||
    !Number.isSafeInteger(txTimestamp) ||
    txTimestamp < 0
  ) {
    return NextResponse.json(
      { error: "Invalid ledger or timestamp returned by RPC" },
      { status: 502 }
    );
  }

  // Validate route state & enforce standard SAC allowlist for Path B sweeps/refunds.
  let targetToken: string;
  if (mode === "sweep") {
    if (!route) {
      return NextResponse.json(
        { error: "Route not found on-chain (use stray refund mode instead)" },
        { status: 404 }
      );
    }
    if (txLedger <= Number(route.created_ledger)) {
      return NextResponse.json(
        {
          error:
            "Deposit occurred before or on the route creation ledger (use stray refund)",
        },
        { status: 400 }
      );
    }
    targetToken = route.token;
  } else {
    const reqToken = typeof body.token === "string" ? body.token.trim() : "";
    if (!StrKey.isValidContract(reqToken)) {
      return NextResponse.json(
        { error: "Valid token contract ID (C...) required for stray refund" },
        { status: 400 }
      );
    }
    if (
      route &&
      txLedger > Number(route.created_ledger) &&
      reqToken === route.token
    ) {
      return NextResponse.json(
        { error: "Route is active for this deposit; cannot stray-refund." },
        { status: 400 }
      );
    }
    targetToken = reqToken;
  }

  if (!ALLOWED_SAC_TOKENS.has(targetToken)) {
    return NextResponse.json(
      {
        error:
          "Direct W-address attestation is restricted to allowlisted standard Stellar Asset Contracts (XLM / USDC).",
      },
      { status: 400 }
    );
  }

  // Extract canonical contract events across all ops, always advancing globalIdx strictly.
  const opEventLists = txRes.events?.contractEventsXdr || [];
  let globalIdx = 0;
  let sawMatchingEvent = false;
  let checkedCount = 0;
  let matched: { eventIndex: number; from: string; amount: bigint } | null = null;

  try {
    outer: for (const opEvents of opEventLists) {
      for (const ev of opEvents) {
        const currentIndex = globalIdx++;
        if (requestedEventIndex !== null && currentIndex !== requestedEventIndex) {
          continue;
        }
        let candidate: { eventIndex: number; from: string; amount: bigint } | null = null;
        try {
          const rawCid = ev.contractId?.value;
          if (!rawCid) continue;
          const evContractId = StrKey.encodeContract(Buffer.from(rawCid));
          if (evContractId !== targetToken) continue;

          const evType = (ev as unknown as { type?: { name?: string } | string }).type;
          const evTypeName = typeof evType === "string" ? evType : evType?.name;
          if (evTypeName !== "contract") continue;

          if (!("v0" in ev.body) || !ev.body.v0) continue;
          const v0 = ev.body.v0;
          const topics = v0.topics.map((t) => scValToNative(t));
          if (topics.length < 3 || topics[0] !== "transfer") continue;
          if (typeof topics[1] !== "string" || typeof topics[2] !== "string") continue;
          const fromAddr = topics[1];
          const toAddr = topics[2];
          if (
            toAddr !== CONTRACT_ID ||
            fromAddr === CONTRACT_ID ||
            !isValidStellarAddress(fromAddr)
          ) {
            continue;
          }

          const valNative = scValToNative(v0.data);
          if (
            valNative &&
            typeof valNative === "object" &&
            "amount" in valNative &&
            "to_muxed_id" in valNative
          ) {
            const obj = valNative as { amount: unknown; to_muxed_id: unknown };
            if (typeof obj.amount !== "bigint" || typeof obj.to_muxed_id !== "bigint") {
              continue;
            }
            if (
              obj.to_muxed_id === muxId &&
              obj.amount > 0n &&
              obj.amount <= MAX_I128
            ) {
              candidate = {
                eventIndex: currentIndex,
                from: fromAddr,
                amount: obj.amount,
              };
            }
          }
        } catch {
          continue;
        }

        if (!candidate) continue;
        sawMatchingEvent = true;
        if (checkedCount >= MAX_EVENT_CHECKS) break outer;
        checkedCount += 1;

        const swept = await isEventSweptOnChain(
          server,
          txHash,
          targetToken,
          candidate.eventIndex
        );
        if (!swept) {
          matched = candidate;
          break outer;
        }
      }
    }
  } catch {
    return NextResponse.json(
      { error: "Stellar RPC verification check failed. Please retry." },
      { status: 502 }
    );
  }

  if (!sawMatchingEvent) {
    return NextResponse.json(
      {
        error:
          "No verified SAC transfer to this W-address ID found in transaction.",
      },
      { status: 404 }
    );
  }

  if (!matched) {
    return NextResponse.json(
      {
        error:
          "This deposit was already distributed or refunded. (Contract #14)",
      },
      { status: 409 }
    );
  }

  const expiryTs = Math.floor(Date.now() / 1000) + 300;
  const digest =
    mode === "sweep"
      ? buildSweepDigest({
          contractId: CONTRACT_ID,
          txHashHex: txHash,
          eventIndex: matched.eventIndex,
          txLedger,
          txTimestamp,
          muxId,
          from: matched.from,
          token: targetToken,
          amount: matched.amount,
          expiryTs,
        })
      : buildStrayDigest({
          contractId: CONTRACT_ID,
          txHashHex: txHash,
          eventIndex: matched.eventIndex,
          txLedger,
          muxId,
          from: matched.from,
          token: targetToken,
          amount: matched.amount,
          expiryTs,
        });

  let sig: Buffer;
  try {
    sig = ed25519SignRaw(ATTESTER_SECRET_HEX, digest);
  } catch {
    return NextResponse.json(
      { error: "Server attester signing error" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    mode,
    eventIndex: matched.eventIndex,
    txLedger,
    txTimestamp,
    from: matched.from,
    amount: matched.amount.toString(),
    expiryTs,
    sigHex: sig.toString("hex"),
  });
}

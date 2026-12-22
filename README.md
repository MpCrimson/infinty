# MuxRoute — Programmable CAP-84 Muxed Payment Router on Stellar Protocol 30

**One Soroban smart contract. Unlimited free, memo-less `W...` payment addresses that automatically split or waterfall incoming funds on-chain in ~5 seconds.**

Built for **Stellar Hacks: Full Orbit (Dec 2026)** on **Protocol 30 (`Bell`)**.

---

## What It Does (And Who It Is For)

Creators, marketplaces, and teams receiving multi-party payments on Stellar previously had two painful choices: deploy thousands of separate accounts (high reserve/rent cost) or share one account and beg payers to type a Memo (lost funds, manual payout servers).

**MuxRoute** turns Stellar Protocol 30's native **CAP-84 muxed contract addresses (`W...`)** into a no-code programmable payment router:
- **Zero-memo, zero-rent addresses:** One single contract (`CCA634...2IGQ`) issues unlimited unique `W...` addresses (`mux_id: u64`).
- **Two immutable payout engines:**
  1. **Percentage Split:** Route incoming funds across `1–10` wallets summing to `10,000` bps (`100%`), with rounding dust assigned to the first recipient so zero stroops are trapped.
  2. **Waterfall:** Pay a primary recipient up to a fixed cap (e.g., first `20 XLM` / `500 USDC`), then automatically split all overflow across secondary recipients.
- **Built-in guards & Push-DoS protection:** Pinned single asset per route, optional `min_amount` and `deadline_ts`, and `try_transfer` → on-chain `Claimable` fallback so a missing trustline on one wallet never blocks or traps payouts for everyone else.
- **Zero database:** Rules live on-chain in Soroban Persistent storage; payment verification reads directly from Stellar Testnet RPC (`getTransaction` + `getEvents`).

---

## Live on Stellar Protocol 30 Testnet (Verifiable Proof)

| Artifact | Value / Explorer Link |
| :--- | :--- |
| **Network** | Stellar Testnet (Protocol 30 `Bell`) |
| **Contract ID** | `CCA634SMJFPZ2WXTK2CFH2MHK6R4BIY4MPV5WFGHXNRB7H2CE3E62IGQ` ([Stellar Lab](https://lab.stellar.org/r/testnet/contract/CCA634SMJFPZ2WXTK2CFH2MHK6R4BIY4MPV5WFGHXNRB7H2CE3E62IGQ) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CCA634SMJFPZ2WXTK2CFH2MHK6R4BIY4MPV5WFGHXNRB7H2CE3E62IGQ)) |
| **WASM Hash** | `4e449c2bb9c65e976710f45016694195ee540cc66d69501f263a50296fcd9dd1` (`20,840` bytes optimized, 14 entrypoints) |
| **Deploy Tx (`__constructor`)** | [`48a28642...6e1c`](https://stellar.expert/explorer/testnet/tx/48a28642c3575c00161467618f5164908e39f39f49b271206aba968fc0616e1c) |
| **Demo Route #1 (`80/15/5 XLM Split`)** | Created in [`1b5cdd04...b647`](https://stellar.expert/explorer/testnet/tx/1b5cdd0400b6ed400691655d86312663268ea5dc42e3cf1d30fe96770d85b647) |
| **Demo Route #2 (`Waterfall 20 XLM → 80/20`)** | Created in [`6b409ccd...a4dd`](https://stellar.expert/explorer/testnet/tx/6b409ccd0db51903bf11043e1082e3c31f4c5715ad991f84fd9ab9cc0d9ca4dd) |
| **Demo Route #3 (`80/20 USDC Split`)** | Created in [`3b59ad65...87c1`](https://stellar.expert/explorer/testnet/tx/3b59ad6579b5ca9ce65ac9b4737ead9d2355bd9385f7b1783b9510b6909e87c1) |

---

## Security Architecture & Honest Limitations

### What Is Live & Enforced On-Chain
- **Atomic `__constructor`:** Admin and attester key set at deploy time (zero `init()` front-run window).
- **Immutable routes + pinned token:** Once created, recipients, basis points, and token cannot be altered (blocks bait-and-switch edits and spam-token Waterfall cap bypass).
- **Push-Transfer DoS protection + Solvency invariant:** `try_transfer` credits `Claimable(recipient, token)` and increments `TotalClaimable(token)` if any recipient fails (e.g., missing trustline). `sweep_muxed` enforces `amount <= balance - TotalClaimable`, so sweeps can never touch reserved `Claimable` balances.
- **Replay, snipe & wrong-token protection on `sweep_muxed` / `refund_stray`:** `SweptEvent` is keyed by `(tx_hash, token, event_index)` in Temporary storage (TTL >= ~60 days > ~30-day `MAX_SWEEP_AGE_LEDGERS`), enforces `tx_ledger > route.created_ledger` (anti-same-ledger snipe), binds `env.ledger().network_id()` into Ed25519 digests, verifies exact `bal_after - bal_before == amount` (enforced in Path A `deposit_to_muxed`), enforces a server-side standard SAC allowlist (`XLM`/`USDC`) on `/api/verify-muxed`, and allows `refund_stray` within 30 days for unused IDs (`#0`, `#999`), pre/same-ledger sends, or wrong-token sends to active routes.
- **Native on-chain CAP-84 `MuxedAddress` parsing (`deposit_to_muxed`):** Verifies `to.address() == current_contract_address()` and extracts `to.id()` in Rust—rejecting non-muxed addresses and foreign contract `W...` addresses.
- **Adversarial Rust test suite (`contracts/mux_route/src/test.rs`):** **18/18 passing tests** (zero compiler warnings) covering dust rounding, Waterfall overflow, invalid routes/self-recipient/duplicates, underpayment & deadline expiry, missing-trustline Push-DoS → `Claimable` + solvency attack, fee-on-transfer solvency protection, multi-op & multi-token `tx_hash` non-collision, same-ledger snipe protection, forged Ed25519 signatures, old attester key rejection after rotation, Path B pause isolation, native CAP-84 `MuxedAddress` spoofing, wrong-token & stray refunds, cross-function signature replay, and unauthorized admin/claim auth panics.

### Current Limitations (Transparent Disclosure)
1. **Path A vs. Path B trust model:** Checkout Path A (`deposit_to_muxed`) is **100% trustless** and holds zero balance between transactions. Direct `W...` sends (Path B, `sweep_muxed`) rely on `/api/verify-muxed` extracting canonical `contractEventsXdr` from `getTransaction` and signing an Ed25519 attestation, because Soroban SAC `transfer()` does not invoke a receive callback hook on destination contracts. The contract mitigates attester risk via `TotalClaimable` isolation, `set_sweeps_paused`, and `set_attester`.
2. **Off-chain labels:** Friendly recipient names (`Alex`, `Sam`) are stored locally in browser `localStorage`; the checkout UI always renders the real truncated Stellar address next to any label.
3. **Testnet only & no CCTP bridge in MVP:** Deployed and tested strictly on Stellar Testnet (`XLM` / `USDC` SAC). Cross-chain Circle CCTP is intentionally out of scope for this self-tested MVP so core Protocol 30 mechanics remain 100% verifiable with zero mocked bridge steps.
4. **30-day Path B window & static preview note:** Direct `W...` transfers must be swept or stray-refunded within ~30 days (`MAX_SWEEP_AGE_LEDGERS`). Static previews (GitHub Pages) support Path A checkout, route creation, and live RPC inspection, while Path B `/api/verify-muxed` requires a Node.js host (`localhost` or Vercel).

---

## How to Run

### Prerequisites
- **Node.js `>= 22.12`** (to run the web app)
- *(Optional, for contract tests/rebuild)* **Rust** (`wasm32v1-none` target) & **Stellar CLI `30.0.1+`**

### 1. Run the Web App (One Command)
```bash
cd web
cp .env.example .env.local
# Set NEXT_PUBLIC_MUXROUTE_CONTRACT_ID=CCA634SMJFPZ2WXTK2CFH2MHK6R4BIY4MPV5WFGHXNRB7H2CE3E62IGQ
# (Optional: set ATTESTER_SECRET_HEX only if running Path B /api/verify-muxed locally)
npm install
npm run dev
```
Open `http://localhost:3000`.
- Click **Connect wallet → 1-Click Testnet Demo Wallet** (auto-funded via Friendbot—no browser extension required) or connect **Freighter / Varial** on Testnet.
- Visit `/pay/1` to test the live **80/15/5 Split** on Testnet, `/pay/4` for the live unfilled **Waterfall** (`/pay/2` shows a completed 20 XLM cap waterfall), or `/create` to deploy your own `W...` address.

### 2. Run Soroban Unit & Adversarial Security Tests
```bash
cargo test -- --nocapture
```

### 3. Rebuild Protocol 30 Contract WASM
```bash
stellar contract build
```

# Aequitas Protocol — Programmable B2B Supplier Payments with Symmetric Dispute Balance

> Built for the **Cardano DevX Hackathon 2026** using [`cardano-init`](https://github.com/input-output-hk/cardano-init) and IOG's [`contracts-library`](https://github.com/input-output-hk/contracts-library).
>
> 🌐 **Live Preprod dApp:** [`aequitas-protocol.pages.dev`](https://aequitas-protocol.pages.dev/) · 📄 **Protocol Specification:** [`spec/aequitas.md`](spec/aequitas.md) · 📊 **Business Pitch Deck:** [`pitch.pdf`](pitch.pdf)

---

## 1. Concept & Vision

In Roman law and philosophy, ***Aequitas*** represents equity, proportionality, and symmetric fairness — the balance scale rather than unilateral power.

**Aequitas Protocol** brings that equilibrium to B2B commercial settlements on Cardano. Companies lock supplier tranche payments on-chain while retaining a **"Fair-Hold" (Bounded Dispute Freeze)** if a delivery or quality incident occurs — **enforced on-chain (with a compiled 30-day hard cap) and verified across 37 Aiken tests to expire automatically and prevent chaining**, protecting suppliers from indefinite working-capital freezes (*griefing*) while protecting buyers against non-delivery through timestamped 32-byte SHA-256 delivery commitments (`SubmitProof` / `ReclaimExpired`) and time-bounded neutral arbitration.

*Engineered by [TreeTech](https://www.treetech.ar) (Bahía Blanca, Argentina).*

---

## 2. Business Model (A Real Mainnet Business)

### The Real-World B2B Problem
When automating B2B payments in manufacturing, logistics, industrial services, or software outsourcing, two opposing fears block adoption:
1. **The Buyer's Fear:** With blind automated vesting, if a supplier misses delivery or ships defective goods, funds unlock anyway and are unrecoverable.
2. **The Supplier's Fear:** With an unrestricted buyer "pause" button, a bad-faith buyer can freeze payment indefinitely as free treasury financing (*griefing*).

Traditional bank escrows and letters of credit carry high legal overhead and slow turnaround, pricing out mid-market SMEs. While Cardano already has general-purpose escrow and milestone prototypes, Aequitas specifically targets **symmetric, time-bounded dispute resolution** for operational B2B payments.

### 01 · Who Pays (Target Customers)
* **Primary Customers:** B2B SMEs, manufacturing & agro-industrial buyers, logistics operators, cross-border software studios, and DAOs contracting real-world vendors (\$5k–\$250k/month in recurring supplier disbursements).
* **Why Aequitas:** Symmetric, code-enforced guarantees — buyers are protected from non-delivery (`SubmitProof` deadline + `ReclaimExpired`) and defects (`Pause` + `ResolveDispute`), while suppliers are protected from indefinite freezes (`pause_until` capped at 30 days + `pause_used: Bool` + open exit paths).

### 02 · How It Earns (SaaS-First Revenue Model)
Because the on-chain Plutus V3 validator is open and settles **100% of locked principal** directly between Buyer and Supplier (zero on-chain fee deduction), revenue comes cleanly from the **B2B Operational SaaS layer** (dashboard, offline PDF SHA-256 verification ledger, REST API, and ERP/IIoT webhooks):

| Tier | Pricing | Operational Scope |
|---|---|---|
| **Open Protocol** | **\$0 / mo** | Direct CIP-30 wallet access to the open Plutus V3 validator (Cardano network tx fees only; zero protocol take) |
| **Operations Pro (B2B SME)** | **\$149 / mo** | Multi-supplier treasury dashboard, role-gated workflows, local PDF SHA-256 verification ledger & Go REST API |
| **Enterprise & IIoT** | **\$499 / mo** | Unlimited supplier streams, ERP connectors, custom SLA routing & external IIoT incident webhooks (e.g., Pleroma) |

* **Unit Economics & MVP Transparency:** Non-custodial Cardano execution plus a lightweight Go backend keep cloud infrastructure under \$300/mo — meaning **<5 Operations Pro SMEs** cover hosting costs, and **20 SMEs** represent **~\$3,000 MRR (\$36,000 ARR)** in predictable recurring SaaS revenue. Optional on-chain fee routing via `ContractsLibrary` `Settings` is scoped for Mainnet v2 alongside Cardano Native Stablecoins (**USDM / USDA**) to eliminate ADA price volatility for B2B invoices.

### 03 · Why Now (Measured Cardano DeFi Gap)
In the **AlphaGrowth Cardano DeFi Audit** (Cardano overall: `51.3 / 100` vs. Ethereum `96.3`, Sui `72.3`), two of Cardano's weakest categories are:
* **Wallets / Business Smart Accounts (`50.0 / 100`)**
* **Multisig & Treasury (`43.8 / 100`)**

Cardano has basic multisigs and token vesting, but lacks **B2B operational payment accounts** with symmetric buyer/supplier dispute guarantees.

### External IIoT Integration (Optional Ecosystem Synergy)
Aequitas does **not** claim to certify physical reality or replace industrial edge historians; it anchors **timestamped 32-byte SHA-256 delivery commitments** (signed PDF delivery receipts, invoices, or external machine batch digests) and enforces symmetric financial settlement on Cardano. Its **Go SaaS backend** exposes a webhook (`POST /api/webhooks/pleroma`) so external monitoring systems — such as TreeTech's existing industrial IoT platform **Pleroma** (designed around ALCOA+ data integrity principles at the equipment edge) — can flag an active order for buyer review before funds unlock.

---

## 3. Technical Architecture

```
aequitas/
├── Justfile                    # Top-level orchestration (build, test, frontend, clean)
├── .github/workflows/ci.yml    # Ubuntu CI running `just build` + `just test` (incl. Yaci DevKit E2E)
├── .env / .env.example         # Shared network & provider seam (Koios / Blockfrost / Demeter)
├── on-chain/                   # Aiken Plutus V3 validator + ContractsLibrary composition (37 tests)
├── off-chain/                  # MeshJS TypeScript SDK, CLI & Preprod Settings deployment (12 unit + E2E tests)
├── backend/                    # Go SaaS API — canonical SHA-256 sealing, B2B orders & incident webhooks
├── frontend/                   # React + Vite CIP-30 Preprod dApp (`just frontend`) + Cloudflare Pages proxy
├── devnet/                     # Yaci DevKit local Cardano chain & E2E integration tests
├── blueprint/                  # CIP-57 Plutus blueprint (generated artifact)
└── spec/                       # Formal Markdown protocol specification
```

### Composing `ContractsLibrary` + Custom Aiken Validator
1. **`ContractsLibrary` Primitives Used:**
   * **`Settings` (`contracts_library/settings/utils` & `@contracts-library/meshjs`):** Read as a **reference input** on state-advancing transitions (`SubmitProof`, `Pause`) to enforce protocol-wide emergency pausing (`!settings.pause_protocol`), while terminal exit paths (`Claim`, `ReclaimExpired`, `ResolveDispute`) stay **permanently enabled** so user funds always remain withdrawable without admin custody.
   * **`authorization.is_authorized` (`contracts_library/authorization`):** Used for all three roles (`buyer`, `supplier`, `arbitrator`), natively supporting both standard `VerificationKey` wallets and `Script` credentials (e.g., ContractsLibrary Smart Wallets or 2-of-3 DAOs via `withdraw-0`).
2. **Core Hackathon Innovation — The `aequitas` Plutus V3 Validator (`on-chain/`):**
   * **`SubmitProof` (Supplier):** Anchors a timestamped 32-byte SHA-256 delivery commitment before `delivery_deadline` (tx validity span capped at 15 min), opening the buyer's inspection window (`claimable_after`).
   * **`ReclaimExpired` (Buyer):** Reclaims 100% of UTxO lovelace if `delivery_deadline` passes with `proof_hash == None`.
   * **`Pause` (Buyer):** Triggers a **single, time-bounded freeze** (`pause_used = True`, `pause_until = tx_upper + min(max_pause_duration_ms, 30 days)`), with tx validity span capped at 15 min (`900_000 ms`). Any second pause attempt is rejected on-chain.
   * **`ResolveDispute` (Arbitrator):** Valid strictly while `tx_upper < pause_until`. Enforces full UTxO payout (`>= max(datum.amount_lovelace, lovelace_of(own_input.value))`) exclusively to Buyer or Supplier.
   * **`Claim` (Supplier):** Releases full UTxO payout once `claimable_after` is reached (unpaused) OR `max(pause_until, claimable_after)` expires without arbitrator reversal.

---

## 4. Preprod Deployment (All 3 State-Machine Paths Verified on Cardano Preprod)

The protocol's `ContractsLibrary` **Settings** instance and the hardened **`aequitas` Plutus V3 spending validator** are deployed and empirically verified across **all 3 execution paths** (Happy Path, Fair-Hold Dispute + Arbitration, and Non-Delivery Reclaim) on **Cardano Preprod** (`off-chain/settings.json`):

| Component | Network | Identifier / Address |
|---|---|---|
| `Settings` NFT Policy ID (`ContractsLibrary`) | `preprod` | `5e34d80c45e2744833f32136c5588cf5f77b04e292eb61f1544d5a04` |
| `Settings` NFT Asset Name (hex `"settings"`) | `preprod` | `73657474696e6773` |
| `Settings` Script Address (`ContractsLibrary`) | `preprod` | `addr_test1wp0rfkqvgh38gjpn7vsnd32c3n6lw7cyu2fwkc0323x45pq9a3h2w` |
| `aequitas` Spending Validator Script Hash | `preprod` | `67a77ff8804b00fc65a61b10b9e277396f6fe00c6d56adb202af56d8` |
| `aequitas` Spending Validator Address | `preprod` | `addr_test1wpn6wllcsp9splr95cd3pw0zwuuk7mlqp3k4dtdjq2h4dkqrjalse` |

### Verified Preprod Transactions & Empirical Execution Metrics

| Path / Action | Block | Size (B) | Mem Units | CPU Steps | Fee (ADA) | Transaction Hash (Cardanoscan Preprod) |
|---|---:|---:|---:|---:|---:|---|
| `LaunchSettings` *(ContractsLibrary)* | 5513241 | 3,280 | 122,737 | 44,845,068 | 0.310061 | [`16e62789…0e0f`](https://preprod.cardanoscan.io/transaction/16e627894a0dd06a1bac3dee1f27ce49a1438e983eca843ffda10ce071d10e0f) |
| **Path 1 · `Fund`** (`10 tADA`) | 5521062 | 406 | — | — | 0.173289 | [`0f247985…0a54`](https://preprod.cardanoscan.io/transaction/0f2479853f84713816cde5f60f914517bea46d6ccce3580369a4b029f42b0a54) |
| **Path 1 · `SubmitProof`** (SHA-256) | 5521089 | 4,845 | 284,525 | 110,942,820 | 0.393022 | [`ced684bc…4fbc`](https://preprod.cardanoscan.io/transaction/ced684bc676bc5f7e0edab66de8f031b12983ad2ab01b143439a2c87260a4fbc) |
| **Path 1 · `Claim`** (`10 tADA` → Supplier) | 5521096 | 4,603 | 191,295 | 71,803,344 | 0.374172 | [`a8aab8e4…d01b`](https://preprod.cardanoscan.io/transaction/a8aab8e4fb24a1c5eebce02ed4dfbf696582bf1d398c8c9719e62921e453d01b) |
| **Path 2 · `Fund`** (`10 tADA`) | 5521099 | 410 | — | — | 0.173465 | [`b2b6f6e1…cb75`](https://preprod.cardanoscan.io/transaction/b2b6f6e1e17436d39ff765b99cc5092df0b694aa346a1d0858813e07166fcb75) |
| **Path 2 · `SubmitProof`** (SHA-256) | 5521102 | 4,849 | 284,525 | 110,942,820 | 0.393198 | [`e7920074…490b`](https://preprod.cardanoscan.io/transaction/e79200744a59040b1d316e26efadaa94d5a5b38734ee37f95553170f42a0490b) |
| **Path 2 · `Pause`** (1x Fair-Hold) | 5521106 | 4,824 | 289,542 | 113,213,987 | 0.392551 | [`52cc79a6…2e01`](https://preprod.cardanoscan.io/transaction/52cc79a63d247c9f6335d5ac76e52b7e15d93c677379368b165be60fe28d2e01) |
| **Path 2 · `ResolveDispute`** (Arbitrator → Buyer) | 5521108 | 4,613 | 201,076 | 75,617,751 | 0.375452 | [`fe0758a5…79bd`](https://preprod.cardanoscan.io/transaction/fe0758a5b480df457862397ccbf5f8b2c54649cd50d93bf08061ce516ced79bd) |
| **Path 3 · `Fund`** (`10 tADA`) | 5521110 | 406 | — | — | 0.173289 | [`d09d0255…f770`](https://preprod.cardanoscan.io/transaction/d09d0255079b28a633704264690851c3f8db78091f6905fea2569231c588f770) |
| **Path 3 · `ReclaimExpired`** (`10 tADA` → Buyer) | 5521112 | 4,603 | 174,361 | 65,480,406 | 0.372739 | [`23efefb8…6a2c`](https://preprod.cardanoscan.io/transaction/23efefb815796ad2278d331a60e44e19057dc4a1e7f8bb052fd0526dd7326a2c) |

*Every Plutus V3 transition consumes **< 2.1% of Cardano's per-tx memory cap** and **< 1.2% of Cardano's per-tx CPU cap**, with total transaction fees between **0.373 and 0.393 ADA** (expected to drop further when deployed via CIP-33 reference scripts).*

---

## 5. Quick Start & Judge Demo Walkthrough

### Hosted Preprod Demo (Zero Install)
Open **[https://aequitas-protocol.pages.dev/](https://aequitas-protocol.pages.dev/)** directly with any Cardano Preprod CIP-30 wallet (Lace, Eternl, Vespr).

### Provider Configuration (`.env.example` & `frontend/.env.example`)
Copy `.env.example` to `.env` (or `frontend/.env.example` to `frontend/.env`) and supply **either** a **Blockfrost Preprod key** (`BLOCKFROST_API_KEY` / `VITE_BLOCKFROST_API_KEY`) **or** a **Koios API token** (`KOIOS_API_KEY` / `VITE_KOIOS_API_KEY`). If left blank, the frontend defaults to the Koios Preprod public tier and also accepts a runtime key in the top-bar **Provider** drawer.

### Single-Command Local Preprod Frontend (`just frontend`)
```bash
just frontend          # Builds blueprint + SDK, starts Go SaaS API (:8090) & Preprod dApp (http://localhost:5173)
```

### 3-Minute Judge Walkthrough on Preprod
1. Connect any **Cardano Preprod** CIP-30 wallet (Lace, Eternl, Vespr) with tADA from the [Cardano Preprod Faucet](https://docs.cardano.org/cardano-testnets/tools/faucet/).
2. Go to **New Payment Tranche**, keep **Interactive Demo Profile** (3m review · 4m hold), leave Supplier/Arbitrator blank for single-wallet testing (or paste distinct Preprod addresses), and click **Sign & Fund Tranche**.
3. Switch to **Delivery Proof**, drop any local PDF/file (hashed locally in browser — never uploaded), and click **Seal & Anchor Proof on Cardano Preprod**.
4. Return to **Active Settlements**:
   * Drop the **same PDF** into **Verify received document** → green `✓ Matches on-chain SHA-256` (or drop any modified file → red `✗ Hash mismatch`).
   * Click **Activate 1x Bounded Fair-Hold** during the 3-minute inspection window to test the non-chainable pause and Arbitrator resolution, or wait for the countdown to unlock **Claim Settled Principal**.

### Build & Test Commands
```bash
just build             # Compile Aiken validator, MeshJS SDK, Go SaaS backend, and Vite frontend bundle
just test              # Run Aiken (37 tests), MeshJS (12 tests), Go backend tests, frontend typecheck & Yaci devnet E2E
just test-on-chain     # Run Aiken validator unit & security suite only
just clean             # Clean all build artifacts
```

---

## 6. Security Model, Known Limitations & Original Work Disclosure

### Known Limitations & Mainnet v2 Roadmap
* **Unauthenticated Tranche UTxOs (No One-Shot Thread Token yet):** Anyone can send a UTxO to the script address with an arbitrary inline datum. Our frontend mitigates TVL spoofing by summing actual UTxO lovelace and filtering underfunded datums (`actualLovelace < datum.amountLovelace`); a one-shot per-tranche minting policy is planned for Mainnet v2.
* **Emergency `Settings` Pause Asymmetry:** While terminal exits (`Claim`, `ReclaimExpired`, `ResolveDispute`) stay open during a `Settings` emergency pause so funds are never frozen, blocking `SubmitProof` or `Pause` while deadlines keep ticking could temporarily disadvantage the party that needs to advance a state during an emergency. In production, `Settings` admin governance should be held by a timelocked multisig/DAO rather than a single key.
* **Off-Chain Arbitrator Governance & Single-Sided Funding:** Because the buyer locks the tranche unilaterally, arbitrator neutrality is an off-chain commercial agreement (the frontend flags `⚠ Non-Neutral Arbitrator` whenever `arbitrator == buyer` or `supplier`). Mainnet v2 will support turnkey 2-of-3 Smart Wallet arbitrators and counterparty co-signing.
* **ADA Principal Volatility & Payment-Credential Payout Matching:** Preprod settles in `tADA` for universal judge testability and validates `output.address.payment_credential == recipient` (standard pattern compatible with enterprise and base addresses). Mainnet v2 will support Cardano Native Stablecoins (**USDM / USDA**) and full value/staking-credential preservation.

### What Is New vs. Pre-Existing / Open-Source
* **100% Built During the Hackathon:** `on-chain/lib/aequitas/*`, `on-chain/validators/aequitas.ak` (37 unit & exploit-defense tests), `off-chain/src/contract.ts` & tests, `backend/` (Go SaaS REST API & tests), `frontend/` (React + Vite CIP-30 Preprod dApp + Cloudflare Pages proxy), `spec/aequitas.md`, and `.github/workflows/ci.yml`.
* **Open-Source / Hackathon Tooling Identified:** Initial repository scaffold from [`input-output-hk/cardano-init`](https://github.com/input-output-hk/cardano-init) (commit `8e855c1`), `Settings` & `authorization` primitives from [`input-output-hk/contracts-library`](https://github.com/input-output-hk/contracts-library), transaction building via [`@meshsdk/core`](https://meshjs.dev/), and local devnet via [`yaci-devkit`](https://github.com/bloxbean/yaci-devkit). **Pleroma** (TreeTech's pre-existing industrial IoT platform) is **not** included in this repository and is referenced solely as an external webhook integration target.

---

## 7. Team

* **Facundo Nicolás Castro** — Software & IIoT Engineer, Founder at [TreeTech](https://www.treetech.ar)

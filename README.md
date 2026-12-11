# Aequitas Protocol — Programmable B2B Supplier Payments with Symmetric Dispute Balance

> Built for the **Cardano DevX Hackathon 2026** using [`cardano-init`](https://github.com/input-output-hk/cardano-init) and IOG's [`contracts-library`](https://github.com/input-output-hk/contracts-library).
>
> 📄 **Protocol Specification:** [`spec/aequitas.md`](spec/aequitas.md) · 📊 **Business Pitch Deck:** [`pitch.pdf`](pitch.pdf)

---

## 1. Concept & Vision

In Roman law and philosophy, ***Aequitas*** represents equity, proportionality, and symmetric fairness — the balance scale rather than unilateral power.

**Aequitas Protocol** brings that equilibrium to B2B commercial settlements on Cardano. Companies lock supplier tranche payments on-chain while retaining a **"Fair-Hold" (Bounded Dispute Freeze)** if a delivery or quality incident occurs — **mathematically guaranteed on-chain to expire automatically (e.g., 7 days) and impossible to chain**, preventing indefinite working-capital freezes (*griefing*) while protecting buyers against non-delivery through mandatory 32-byte SHA-256 delivery proof commitments and time-bounded neutral arbitration.

*Engineered by [TreeTech](https://www.treetech.ar) (Bahía Blanca, Argentina).*

---

## 2. Business Model (A Real Mainnet Business)

### The Real-World B2B Problem
When automating B2B payments in manufacturing, logistics, industrial services, or software outsourcing, two opposing fears block adoption:
1. **The Buyer's Fear:** With blind automated vesting, if a supplier misses delivery or ships defective goods, funds unlock anyway and are unrecoverable.
2. **The Supplier's Fear:** With an unrestricted buyer "pause" button, a bad-faith buyer can freeze payment indefinitely as free treasury financing (*griefing*).

Traditional instruments (bank escrows, letters of credit) charge **1.5%–3.0% + legal overhead** and are inaccessible to mid-market SMEs.

### 01 · Who Pays (Target Customers)
* **Primary Customers:** B2B SMEs, manufacturing & agro-industrial buyers, logistics operators, cross-border software studios, and DAOs contracting real-world vendors (\$5k–\$250k/month in recurring supplier disbursements).
* **Why Aequitas:** Symmetric, code-enforced guarantees — buyers are protected from non-delivery (`SubmitProof` deadline + `ReclaimExpired`), and suppliers are protected from indefinite freezes (`pause_until` + `pause_used: Bool` + non-custodial escape hatch).

### 02 · How It Earns (Unified Hybrid SaaS + Usage Model)
| Tier | Pricing | Operational Scope |
|---|---|---|
| **Open Wallet (Pay-As-You-Go)** | **\$0 / mo · 0.50% fee** | Direct CIP-30 wallet access for single cross-border milestones & occasional contracts (zero onboarding friction) |
| **Operations Pro (B2B SME)** | **\$149 / mo · 0.15% fee** | Multi-supplier dashboard, 2-of-3 Smart Wallet flows, local PDF SHA-256 verification ledger & Go REST API |
| **Enterprise & IIoT** | **\$499 / mo · Custom** | Unlimited supplier streams, ERP connectors & external IIoT incident webhooks (e.g., Pleroma) |

* **Unit Economics & MVP Transparency:** Just **20 Operations Pro SMEs** generate **~\$3,000 MRR (\$36,000 ARR)** in predictable SaaS revenue before volume fees, covering cloud infrastructure with <5 customers. *Note on MVP scope:* in this hackathon build, the on-chain Plutus V3 validator settles 100% of locked principal directly between Buyer and Supplier (zero on-chain fee deduction); billing is modeled at the B2B SaaS layer, with optional on-chain fee routing via `ContractsLibrary` `Settings` planned for Mainnet v2 alongside Cardano Native Stablecoins (**USDM / USDA**).

### 03 · Why Now (Measured Cardano DeFi Gap)
In the **AlphaGrowth Cardano DeFi Audit** (Cardano overall: `51.3 / 100` vs. Ethereum `96.3`, Sui `72.3`), two of Cardano's weakest categories are:
* **Wallets / Business Smart Accounts (`50.0 / 100`)**
* **Multisig & Treasury (`43.8 / 100`)**

Cardano has basic multisigs and token vesting, but lacks **B2B operational payment accounts** with symmetric buyer/supplier dispute guarantees.

### External IIoT Integration (Optional Ecosystem Synergy)
Aequitas does **not** claim to certify physical reality or replace industrial edge historians; it anchors **32-byte SHA-256 evidence commitments** (signed PDF delivery receipts, invoices, or external machine batch digests) and enforces symmetric financial settlement on Cardano. Its **Go SaaS backend** exposes a clean webhook (`POST /api/webhooks/pleroma`) so external monitoring systems — such as TreeTech's existing industrial IoT platform **Pleroma** (which enforces ALCOA+ integrity at the equipment edge) — can flag an active order for buyer review before funds unlock.

---

## 3. Technical Architecture

```
aequitas/
├── Justfile                    # Top-level orchestration (build, test, frontend, clean)
├── .github/workflows/ci.yml    # Ubuntu CI running `just build` + `just test` (incl. Yaci DevKit E2E)
├── .env / .env.example         # Shared network & provider seam (Koios / Blockfrost / Demeter)
├── on-chain/                   # Aiken Plutus V3 validator + ContractsLibrary composition (25 tests)
├── off-chain/                  # MeshJS TypeScript SDK, CLI & Preprod Settings deployment (12 unit + E2E tests)
├── backend/                    # Go SaaS API — canonical SHA-256 sealing, B2B orders & incident webhooks
├── frontend/                   # React + Vite CIP-30 Preprod dApp (`just frontend`)
├── devnet/                     # Yaci DevKit local Cardano chain & E2E integration tests
├── blueprint/                  # CIP-57 Plutus blueprint (generated artifact)
└── spec/                       # Formal Markdown protocol specification
```

### Composing `ContractsLibrary` + Custom Aiken Validator
1. **`ContractsLibrary` Primitives Used:**
   * **`Settings` (`contracts_library/settings/utils` & `@contracts-library/meshjs`):** Read as a **reference input** on state-advancing transitions (`SubmitProof`, `Pause`) to enforce protocol-wide emergency pausing (`!settings.pause_protocol`), while terminal exit paths (`Claim`, `ReclaimExpired`, `ResolveDispute`) stay **permanently enabled as a non-custodial escape hatch** so no admin key can ever freeze user funds.
   * **`authorization.is_authorized` (`contracts_library/authorization`):** Used for all three roles (`buyer`, `supplier`, `arbitrator`), natively supporting both standard `VerificationKey` wallets and `Script` credentials (e.g., ContractsLibrary Smart Wallets or 2-of-3 DAOs via `withdraw-0`).
2. **Core Hackathon Innovation — The `aequitas` Plutus V3 Validator (`on-chain/`):**
   * **`SubmitProof` (Supplier):** Anchors a 32-byte SHA-256 proof digest before `delivery_deadline` (tx validity span capped at 15 min), opening the buyer's inspection window (`claimable_after`).
   * **`ReclaimExpired` (Buyer):** Reclaims 100% of UTxO lovelace if `delivery_deadline` passes with `proof_hash == None`.
   * **`Pause` (Buyer):** Triggers a **single, time-bounded freeze** (`pause_used = True`, `pause_until = tx_upper + max_pause_duration_ms`). Any second pause attempt is rejected on-chain.
   * **`ResolveDispute` (Arbitrator):** Valid strictly while `tx_upper < pause_until`. Enforces full UTxO payout (`>= max(datum.amount_lovelace, lovelace_of(own_input.value))`) exclusively to Buyer or Supplier.
   * **`Claim` (Supplier):** Releases full UTxO payout once `claimable_after` is reached (unpaused) OR `max(pause_until, claimable_after)` expires without arbitrator reversal.

---

## 4. Preprod Deployment (Live & Verified on Cardano Preprod)

The protocol's `ContractsLibrary` **Settings** instance and the hardened **`aequitas` Plutus V3 spending validator** are deployed and verified end-to-end on **Cardano Preprod** (`off-chain/settings.json`):

| Component | Network | Identifier / Address |
|---|---|---|
| `Settings` NFT Policy ID (`ContractsLibrary`) | `preprod` | `5e34d80c45e2744833f32136c5588cf5f77b04e292eb61f1544d5a04` |
| `Settings` NFT Asset Name (hex `"settings"`) | `preprod` | `73657474696e6773` |
| `Settings` Script Address (`ContractsLibrary`) | `preprod` | `addr_test1wp0rfkqvgh38gjpn7vsnd32c3n6lw7cyu2fwkc0323x45pq9a3h2w` |
| `aequitas` Spending Validator Script Hash | `preprod` | `ec5a2aeea82c95ef1ebe630757c0653037932d6999a7e468f2f56278` |
| `aequitas` Spending Validator Address | `preprod` | `addr_test1wrk952hw4qkftmc7he3sw47qv5cr0yeddxv60erg7t6ky7qkk8tse` |

### Verified Preprod Transactions

| Step | Action | Transaction Hash (Cardanoscan Preprod) |
|---|---|---|
| 1 | Launch `ContractsLibrary` `Settings` (`pause_protocol = false`) | [`16e627894a0dd06a1bac3dee1f27ce49a1438e983eca843ffda10ce071d10e0f`](https://preprod.cardanoscan.io/transaction/16e627894a0dd06a1bac3dee1f27ce49a1438e983eca843ffda10ce071d10e0f) |
| 2 | Fund B2B Payment Tranche (`10 tADA` locked at `aequitas`) | [`70d159d8b28c733da81a0ae8772e2072d63a966e207f1fd415d4b4cb715d262f`](https://preprod.cardanoscan.io/transaction/70d159d8b28c733da81a0ae8772e2072d63a966e207f1fd415d4b4cb715d262f) |
| 3 | `SubmitProof` (Plutus V3 + `Settings` ref input + SHA-256 `0bdf30e9…`) | [`d106ea8b83fb32652d402140e55d490e56afbbd679bb6b3d0988a2545e332fd6`](https://preprod.cardanoscan.io/transaction/d106ea8b83fb32652d402140e55d490e56afbbd679bb6b3d0988a2545e332fd6) |
| 4 | `Claim` (Plutus V3 non-custodial escape-hatch exit → `10 tADA` to Supplier) | [`238b240887770a1745551c3e63cc324323f07d98c980cf3c590720a2f0014543`](https://preprod.cardanoscan.io/transaction/238b240887770a1745551c3e63cc324323f07d98c980cf3c590720a2f0014543) |

---

## 5. Quick Start & Judge Demo Walkthrough

### Provider Configuration (`.env.example` & `frontend/.env.example`)
Copy `.env.example` to `.env` (or `frontend/.env.example` to `frontend/.env`) and supply **either** a **Blockfrost Preprod key** (`BLOCKFROST_API_KEY` / `VITE_BLOCKFROST_API_KEY`) **or** a **Koios API token** (`KOIOS_API_KEY` / `VITE_KOIOS_API_KEY`). If left blank, the frontend defaults to the Koios Preprod public tier and also accepts a runtime key in the top-bar **Provider** drawer.

### Single-Command Preprod Frontend (`just frontend`)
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
just test              # Run Aiken (25 tests), MeshJS (12 tests), Go backend tests, frontend typecheck & Yaci devnet E2E
just test-on-chain     # Run Aiken validator unit & security suite only
just clean             # Clean all build artifacts
```

---

## 6. Security Model, Known Limitations & Original Work Disclosure

### Known Limitations & Mainnet Roadmap
* **Unauthenticated Tranche UTxOs (No One-Shot Thread Token yet):** Anyone can send a UTxO to the script address with an arbitrary inline datum. Our frontend mitigates TVL spoofing by summing actual UTxO lovelace and filtering underfunded datums (`actualLovelace < datum.amountLovelace`); a one-shot per-tranche minting policy is planned for Mainnet v2.
* **Payment-Credential Payout Matching:** Terminal outputs validate `output.address.payment_credential == recipient` (standard pattern compatible with enterprise and base addresses); enforcing full staking address preservation is planned for Mainnet v2.
* **Mainnet Stablecoin Settlement:** Preprod settles in `tADA` for universal judge testability; Mainnet v2 will support Cardano Native Stablecoins (**USDM / USDA**) in the exact same eUTxO state machine.

### What Is New vs. Pre-Existing / Open-Source
* **100% Built During the Hackathon:** `on-chain/lib/aequitas/*`, `on-chain/validators/aequitas.ak` (25 unit & exploit-defense tests), `off-chain/src/contract.ts` & tests, `backend/` (Go SaaS REST API & tests), `frontend/` (React + Vite CIP-30 Preprod dApp), `spec/aequitas.md`, and `.github/workflows/ci.yml`.
* **Open-Source / Hackathon Tooling Identified:** Initial repository scaffold from [`input-output-hk/cardano-init`](https://github.com/input-output-hk/cardano-init) (commit `8e855c1`), `Settings` & `authorization` primitives from [`input-output-hk/contracts-library`](https://github.com/input-output-hk/contracts-library), transaction building via [`@meshsdk/core`](https://meshjs.dev/), and local devnet via [`yaci-devkit`](https://github.com/bloxbean/yaci-devkit). **Pleroma** (TreeTech's pre-existing industrial IoT platform) is **not** included in this repository and is referenced solely as an external webhook integration target.

---

## 7. Team

* **Nicolás Castro** — Software & IIoT Engineer, Founder at [TreeTech](https://www.treetech.ar)

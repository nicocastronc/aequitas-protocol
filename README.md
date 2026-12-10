# Aequitas Protocol — Programmable B2B Supplier Payments with Symmetric Dispute Balance

> Built for the **Cardano DevX Hackathon 2026** using [`cardano-init`](https://github.com/input-output-hk/cardano-init) and IOG's [`contracts-library`](https://github.com/input-output-hk/contracts-library).
>
> 📄 **Protocol Specification:** [`spec/aequitas.md`](spec/aequitas.md) · 🇦🇷 **Análisis Completo en Español (Negocio + Técnico + Roadmap):** [`docs/ESTRATEGIA_ES.md`](docs/ESTRATEGIA_ES.md)

---

## 1. Concept & Vision

In Roman law and philosophy, ***Aequitas*** represents equity, proportionality, and symmetric fairness — the balance scale rather than blind punishment.

**Aequitas Protocol** brings that exact equilibrium to B2B commercial settlements on Cardano. Companies can automate tranche-based supplier payments while retaining an emergency **"Fair-Hold" (Bounded Dispute Freeze)** if an operational or quality incident occurs — **mathematically guaranteed on-chain to expire automatically (e.g., 7 days) and impossible to chain**, preventing indefinite working-capital hostage-taking (*griefing*) while protecting buyers against non-delivery through mandatory cryptographic delivery proofs and time-bounded neutral arbitration.

*Part of the [TreeTech](https://www.treetech.ar) engineering ecosystem alongside **Pleroma** (heterogeneous IIoT integration & ALCOA+ operational traceability).*

---

## 2. Business Analysis (A Real Mainnet Business, Not a Demo)

### The Real-World B2B Problem
When automating B2B payments in manufacturing, cold-chain logistics, industrial services, or software outsourcing, two opposing fears block adoption of programmable payments:
1. **The Buyer's Fear:** With standard crypto vesting or automated transfers, if a supplier fails an SLA, delivers defective goods, or misses a batch requirement, funds unlock anyway and are unrecoverable.
2. **The Supplier's Fear:** If the buyer holds an unrestricted "pause" button on an escrow or vesting stream, the buyer can freeze payment indefinitely as leverage or free treasury financing (*griefing*).

Traditional instruments (letters of credit, bank escrows) charge **1.5%–3% + high fixed legal fees** and are inaccessible to mid-market SMEs.

### 01 · Who Pays (Target Customers)
* **Primary Customers:** B2B SMEs, industrial & agro-industrial operators, cold-chain logistics companies, and DAOs contracting real-world vendors (\$5k–\$250k/month in recurring supplier disbursements).
* **Why Choose Aequitas:** Symmetric, code-enforced guarantees — buyers are protected from non-delivery (`SubmitProof` deadline + `ReclaimExpired`), and suppliers are protected from indefinite freezes (`pause_until` + `pause_used: Bool`).

### 02 · How It Earns (Revenue Model)
Aequitas is built as a **B2B SaaS Platform + On-Chain Settlement Protocol**, relying on predictable recurring revenue rather than speculative token fees:
1. **Primary Revenue — Monthly B2B SaaS Subscription:**
   * **Starter (\$49/mo):** Up to 5 active supplier streams, web dashboard, document SHA-256 hashing, and manual dispute management.
   * **Operations / Pro (\$199/mo):** Up to 30 active supplier streams, multi-user corporate Smart Wallet workflows, **Go SaaS API**, and webhook triggers for operational alerts.
   * **Enterprise (\$499+/mo):** Custom SLA windows, extended compliance audit trails, and IIoT / ERP integrations.
2. **Secondary Revenue — Settlement Micro-Fee:**
   * Optional protocol settlement fee (e.g., `20 bps` / `0.2%`) on high-volume disbursements, governed transparently via `ContractsLibrary` `Settings`.

### 03 · Why Now (Measured Cardano DeFi Gap)
In the **AlphaGrowth Cardano DeFi Audit** (Cardano overall: `51.3 / 100` vs. Ethereum `96.3`, Sui `72.3`), two of Cardano's most underserved categories are:
* **Wallets / Business Smart Accounts (`50.0 / 100`)**
* **Multisig & Treasury (`43.8 / 100`)**

Cardano has basic multisigs and retail token vesting, but lacks **B2B operational payment accounts** with symmetric buyer/supplier dispute guarantees.

### Future Industrial Synergy — TreeTech & Pleroma Integration
Aequitas itself does **not** claim to certify physical reality or replace industrial edge historians; it anchors **32-byte SHA-256 evidence commitments** (signed delivery receipts, invoices, QA reports, or machine batch digests) and enforces symmetric financial settlement rules on Cardano. Because its **Go SaaS backend** exposes clean REST and webhook seams, external industrial monitoring engines — such as [TreeTech](https://www.treetech.ar)'s **Pleroma** (which enforces **ALCOA+** data integrity at the equipment edge) — can feed verified batch digests or threshold excursion alerts directly into Aequitas payment workflows.

---

## 3. Technical Architecture

```
aequitas/
├── Justfile                    # Top-level orchestration (build, test, frontend, clean)
├── .env / .env.example         # Shared network & provider seam (Koios / Blockfrost / Demeter)
├── on-chain/                   # Aiken Plutus V3 validators + ContractsLibrary composition (20 tests)
├── off-chain/                  # MeshJS TypeScript SDK, CLI & preprod Settings deployment (12 tests)
├── backend/                    # Go SaaS API — SHA-256 evidence sealing, B2B orders & incident webhooks
├── frontend/                   # React + Vite CIP-30 Preprod web application (`just frontend`)
├── devnet/                     # Yaci DevKit local Cardano chain & E2E integration tests
├── blueprint/                  # CIP-57 Plutus blueprint (generated artifact)
└── spec/                       # Formal Markdown protocol specification
```

### Composing `ContractsLibrary` + Custom Aiken Validators
1. **`ContractsLibrary` Foundation:**
   * **`Settings` (`contracts_library/settings` & `@contracts-library/meshjs`):** Read as a **reference input** by Aequitas's spending validator to enforce protocol-wide emergency circuit-breaking (`pause_protocol`) and governance parameters.
   * **Corporate Treasury Compatibility (`Smart Wallet` & `Vesting` patterns):** Composes cleanly with M-of-N corporate smart wallets funding supplier tranches.
2. **Core Hackathon Innovation — The `aequitas` State Machine Validator (`on-chain/`):**
   Enforces five deterministic actions over an inline `AequitasDatum`:
   * **`SubmitProof` (Supplier):** Anchors a cryptographic delivery proof (`SHA-256` hash of signed delivery receipt, invoice, or compliance batch log) before `delivery_deadline`, starting the buyer's inspection window (`claimable_after`).
   * **`ReclaimExpired` (Buyer):** If the supplier fails to submit proof by `delivery_deadline`, the buyer unilaterally reclaims 100% of locked funds.
   * **`Pause` (Buyer / Authorized Controller):** If an operational or quality defect is detected after proof submission, triggers a **one-time, time-bounded freeze** (`pause_used = True`, `pause_until = now + max_pause_duration_ms`). Any second pause attempt is rejected on-chain.
   * **`ResolveDispute` (Neutral Arbitrator / 2-of-3):** Valid **strictly while the pause is active** (`now < pause_until`). Settles funds back to the buyer (`Refund`) or releases to the supplier (`Release`).
   * **`Claim` (Supplier):** Releases funds to the supplier once proof is submitted AND either (a) the review window elapsed without a pause, OR (b) `now >= pause_until` expired without arbitrator reversal (**anti-griefing guarantee**).
3. **Go SaaS Backend + Web Frontend:**
   * **Go Service (`backend/`):** B2B organization/order management, off-chain document metadata, deterministic SHA-256 evidence hashing, and incident webhook endpoints.
   * **Frontend (`frontend/` + `@meshsdk/core`):** CIP-30 wallet integration (Lace / Eternl) targeting Cardano **Preprod**, providing dedicated Buyer, Supplier, and Arbitrator views with live dispute countdowns.

---

## 4. Preprod Deployment (Live & Verified on Cardano Preprod)

The protocol's `ContractsLibrary` **Settings** instance and the parameterized **`aequitas` Plutus V3 spending validator** are deployed and verified end-to-end on **Cardano Preprod** (deployment config persisted in [`off-chain/settings.json`](off-chain/settings.json)):

| Component | Network | Identifier / Address |
|---|---|---|
| `Settings` NFT Policy ID (`ContractsLibrary`) | `preprod` | `5e34d80c45e2744833f32136c5588cf5f77b04e292eb61f1544d5a04` |
| `Settings` NFT Asset Name (hex `"settings"`) | `preprod` | `73657474696e6773` |
| `Settings` Script Address (`ContractsLibrary`) | `preprod` | `addr_test1wp0rfkqvgh38gjpn7vsnd32c3n6lw7cyu2fwkc0323x45pq9a3h2w` |
| `aequitas` Spending Validator Script Hash | `preprod` | `567ce3e9d89a218d272e9700d4bdb35577ddb287a3fcec2d3fd48ba9` |
| `aequitas` Spending Validator Address | `preprod` | `addr_test1wpt8eclfmzdzrrf896tsp49akd2h0hdjs73lempd8l2gh2gw9clpl` |

### Verified Preprod Transactions

| Step | Action | Transaction Hash (Cardanoscan Preprod) |
|---|---|---|
| 1 | Launch `ContractsLibrary` `Settings` (`pause_protocol = false`) | [`16e627894a0dd06a1bac3dee1f27ce49a1438e983eca843ffda10ce071d10e0f`](https://preprod.cardanoscan.io/transaction/16e627894a0dd06a1bac3dee1f27ce49a1438e983eca843ffda10ce071d10e0f) |
| 2 | Fund B2B Payment Tranche (`10 tADA` locked at `aequitas`) | [`39377c2df0e9c1079f45a4a3fd1bc448606c779cdd65ea4e7c3aeb34fb9f5cb2`](https://preprod.cardanoscan.io/transaction/39377c2df0e9c1079f45a4a3fd1bc448606c779cdd65ea4e7c3aeb34fb9f5cb2) |
| 3 | `SubmitProof` (Plutus V3 + `Settings` ref input + SHA-256 `c69a30b5…`) | [`b6ab0ce8f3d7fa9e5301285a3741708d54a1c84452dbde157f6675222cd18e99`](https://preprod.cardanoscan.io/transaction/b6ab0ce8f3d7fa9e5301285a3741708d54a1c84452dbde157f6675222cd18e99) |
| 4 | `Claim` (Plutus V3 + `Settings` ref input → principal settled to Supplier) | [`2659f515a97c55c4a692cb9b19e7d0217f29f01270a6f3729cc358f35f16bb59`](https://preprod.cardanoscan.io/transaction/2659f515a97c55c4a692cb9b19e7d0217f29f01270a6f3729cc358f35f16bb59) |

---

## 5. Quick Start & Running the Preprod Frontend

### Provider Configuration (`.env.example` & `frontend/.env.example`)
Copy `.env.example` to `.env` (or `frontend/.env.example` to `frontend/.env`) and supply **either** a **Blockfrost Preprod key** (`BLOCKFROST_API_KEY` / `VITE_BLOCKFROST_API_KEY`) **or** a **Koios API token** (`KOIOS_API_KEY` / `VITE_KOIOS_API_KEY`).
*(If left blank, the frontend defaults to the Koios Preprod public tier and also allows pasting a Blockfrost or Koios key directly in the top-bar **Provider** drawer.)*

### Single-Command Preprod Frontend (`just frontend`)
```bash
just frontend          # Builds blueprint + SDK, starts Go ALCOA+ SaaS API (:8090) & Preprod dApp (http://localhost:5173)
```

### Build & Test Commands
```bash
just build             # Compile Aiken validators, MeshJS SDK, Go SaaS backend, and Vite frontend bundle
just test              # Run Aiken (20 tests), MeshJS (12 tests), Go ALCOA+ tests, frontend typecheck & devnet E2E
just test-on-chain     # Run Aiken validator unit & security suite only
just clean             # Clean all build artifacts
```

---

## 6. Team

* **Nicolás Castro** — Software & IIoT Engineer, Founder at [TreeTech](https://www.treetech.ar)

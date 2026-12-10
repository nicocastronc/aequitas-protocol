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

### Future Industrial Synergy — TreeTech & Pleroma (ALCOA+)
While Aequitas operates standalone for any B2B invoice or milestone contract, its **Go SaaS backend** is architected to connect natively with industrial monitoring systems such as [TreeTech](https://www.treetech.ar)'s **Pleroma** (which enforces **ALCOA+** data integrity across heterogeneous IIoT equipment). In future production rollouts, verified batch telemetry can automatically anchor delivery proofs or trigger the bounded review window upon threshold breaches.

---

## 3. Technical Architecture

```
aequitas/
├── Justfile                    # Top-level orchestration (build, test, clean, frontend)
├── .env / .env.example         # Shared network & provider seam (preprod / local devnet)
├── on-chain/                   # Aiken Plutus V3 validators + ContractsLibrary composition
├── off-chain/                  # MeshJS TypeScript SDK & transaction builders
├── backend/                    # (Planned) Go SaaS API — B2B accounts, SHA-256 proofs, webhooks
├── frontend/                   # (Planned) Web dashboard running against preprod (`just frontend`)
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

## 4. Preprod Deployment (To Be Populated Upon Deployment)

| Component | Network | Hash / Address / Policy ID |
|---|---|---|
| `Settings` NFT Policy ID (`ContractsLibrary`) | `preprod` | `TBD — populated after preprod deploy` |
| `aequitas` Spending Validator Address | `preprod` | `TBD — populated after preprod deploy` |
| `aequitas` Tranche / Receipt Policy ID | `preprod` | `TBD — populated after preprod deploy` |

---

## 5. Quick Start & Commands

Copy `.env.example` to `.env` (configure `CARDANO_NETWORK=preprod` and `DEMETER_API_KEY` for Preprod):

```bash
just build             # Compile Aiken validators (CIP-57 blueprint) & MeshJS off-chain builders
just test              # Run Aiken unit tests, MeshJS off-chain tests, and devnet integration tests
just test-on-chain     # Run Aiken validator test suite only
just clean             # Clean build artifacts
```

*(Once the frontend component is added, `just frontend` will launch the web application configured against `preprod`.)*

---

## 6. Team

* **Nicolás Castro** — Software & IIoT Engineer, Founder at [TreeTech](https://www.treetech.ar)

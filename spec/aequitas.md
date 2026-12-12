# Aequitas Protocol Specification

## Overview

**Aequitas** is a B2B supplier settlement protocol on Cardano enforcing **symmetric dispute balance** through mandatory 32-byte cryptographic delivery proofs and a **time-bounded, non-chainable dispute freeze**.

A **buyer** locks tranche funds at the `aequitas` script address specifying a **supplier**, a neutral **arbitrator**, a `delivery_deadline`, a `review_window_ms`, and a `max_pause_duration_ms`.

1. The **supplier** must submit a 32-byte cryptographic delivery proof (`proof_hash`, e.g., SHA-256 of a signed PDF delivery receipt or external batch report) before `delivery_deadline`. If no proof is anchored in time, the **buyer** reclaims 100% of the funds via `ReclaimExpired`.
2. Submitting proof opens an inspection window (`claimable_after = tx_upper + review_window_ms`). If an operational or quality defect is found within that window, the **buyer** may trigger a one-time `Pause` (`tx_upper <= claimable_after`), freezing settlement until `pause_until = tx_upper + max_pause_duration_ms` and permanently setting `pause_used = True`.
3. Strictly while the pause is active (`tx_upper < pause_until`), the pre-agreed **arbitrator** may execute `ResolveDispute` to either refund the buyer or release funds to the supplier. Payouts always enforce `>= max(datum.amount_lovelace, lovelace_of(own_input.value))` so no signer can skim excess ADA.
4. Once `claimable_after` is reached (when unpaused) OR `max(pause_until, claimable_after)` expires without arbitrator reversal, the **supplier** can unilaterally execute `Claim`.
5. State-advancing transitions (`SubmitProof`, `Pause`) read IOG's [`contracts-library`](https://github.com/input-output-hk/contracts-library) **Settings** UTxO as a reference input (`pause_protocol == False`), while terminal exit paths (`Claim`, `ReclaimExpired`, `ResolveDispute`) remain **always enabled as a non-custodial escape hatch** so no admin key can freeze user funds. All actor checks delegate to `contracts_library/authorization.is_authorized` (`Credential`), natively supporting standard wallets, multisigs, DAOs, and ContractsLibrary Smart Wallets.

## Actors

| Actor | Credential Type | Role |
|---|---|---|
| Buyer | `Credential` (`VerificationKey` or `Script`) | Funds the tranche; reclaims principal if no proof arrives by `delivery_deadline`, or triggers a single bounded `Pause` during the review window. |
| Supplier | `Credential` (`VerificationKey` or `Script`) | Anchors 32-byte delivery proof (`SubmitProof`) and claims payment (`Claim`) after the review window or expired pause. |
| Arbitrator | `Credential` (`VerificationKey` or `Script`) | Neutral mediator (or 2-of-3 multisig / DAO script) fixed in the datum; settles active disputes (`ResolveDispute`) strictly before `pause_until`. |
| Protocol Admin | Settings Admin | Governs the `contracts-library` `Settings` instance (`pause_protocol` global emergency circuit breaker). |

## State & Types

### Constants
- `max_tx_validity_ms = 900_000` (15 minutes): Maximum transaction validity range span permitted on `SubmitProof` and `Pause`, preventing an attacker from stretching future deadlines via an inflated `tx_upper`.
- `hard_max_pause_ms = 2_592_000_000` (30 days): Protocol-level compiled ceiling on any single bounded dispute pause. Even if a buyer sets a larger `max_pause_duration_ms` in the datum, `Pause` clamps the freeze duration to `min(datum.max_pause_duration_ms, hard_max_pause_ms)`.
- `expected_proof_hash_len = 32`: Enforces 256-bit digest size (SHA-256 / Blake2b-256).

### `AequitasDatum`

| Field | Type | Description |
|---|---|---|
| `buyer` | `Credential` | Buyer's payment or script credential. |
| `supplier` | `Credential` | Supplier's payment or script credential. |
| `arbitrator` | `Credential` | Neutral arbitrator's payment or script credential. |
| `amount_lovelace` | `Int` | Locked tranche principal in lovelace (`> 0`). |
| `delivery_deadline` | `Int` | POSIX timestamp (ms) by which delivery proof must be anchored. |
| `review_window_ms` | `Int` | Buyer inspection window (ms, `> 0`) following proof submission. |
| `max_pause_duration_ms` | `Int` | Maximum duration (ms, `> 0`) of the single allowed dispute freeze. |
| `proof_hash` | `Option<ByteArray>` | `None` initially; `Some(32-byte hash)` after `SubmitProof`. |
| `claimable_after` | `Int` | POSIX timestamp (ms) when unpaused `Claim` becomes valid. |
| `pause_used` | `Bool` | `False` initially; flips permanently to `True` on `Pause`. |
| `pause_until` | `Option<Int>` | `None` unless paused; `Some(timestamp)` when paused. |

### `AequitasRedeemer`

- `SubmitProof { proof_hash: ByteArray }`
- `ReclaimExpired`
- `Pause`
- `ResolveDispute { release_to_supplier: Bool }`
- `Claim`

## Validator Rules (`aequitas.aequitas`)

Parameters:
- `settings_policy: PolicyId` — Policy ID of the `contracts-library` Settings NFT.
- `settings_token_name: AssetName` — Asset name of the Settings NFT.

Global preconditions on every spend:
1. Reference input carries the `Settings` NFT with `pause_protocol == False`.
2. Spent UTxO carries an `InlineDatum(AequitasDatum)` with `datum_well_formed(datum)`.
3. Exactly one input in `tx.inputs` shares the validator's payment credential (`single_script_input`).

| Action | Authorized Actor | Validity Range & State Conditions | Output / Transition |
|---|---|---|---|
| `SubmitProof` | `supplier` | `proof_hash == None`, `!pause_used`, `len(hash) == 32`, `tx_upper - tx_lower <= 900_000`, `tx_upper <= delivery_deadline` | Single clean continuing pure-ADA UTxO at identical full address preserving lovelace & immutable terms, `proof_hash = Some(hash)`, `claimable_after = tx_upper + review_window_ms`. |
| `ReclaimExpired` | `buyer` | `proof_hash == None`, `tx_lower > delivery_deadline` | Clean output(s) paying `>= amount_lovelace` to `buyer`. |
| `Pause` | `buyer` | `proof_hash != None`, `!pause_used`, `pause_until == None`, `tx_upper - tx_lower <= 900_000`, `tx_upper <= claimable_after` | Single clean continuing pure-ADA UTxO at identical full address preserving lovelace & immutable terms, `pause_used = True`, `pause_until = Some(tx_upper + max_pause_duration_ms)`. |
| `ResolveDispute` | `arbitrator` | `proof_hash != None`, `pause_used`, `pause_until == Some(t)`, `tx_upper < t` | Clean output(s) paying `>= amount_lovelace` to `supplier` (if `release_to_supplier`) or `buyer` (otherwise). |
| `Claim` | `supplier` | `proof_hash != None` AND (`(pause_until == None && !pause_used && tx_lower >= claimable_after)` OR `(pause_until == Some(t) && pause_used && tx_lower >= t)`) | Clean output(s) paying `>= amount_lovelace` to `supplier`. |

## Security Invariants

1. **Proof Before Payout:** `Claim` is unreachable while `proof_hash == None`. Missing `delivery_deadline` enables `ReclaimExpired` by the buyer.
2. **Single Non-Chainable Freeze (Anti-Griefing):** `Pause` requires `pause_used == False` and permanently sets `pause_used = True`. A buyer can never chain multiple freezes.
3. **Bounded Validity Anti-Stretching:** Both `SubmitProof` and `Pause` enforce `tx_upper - tx_lower <= 900_000` (15 min), preventing an attacker from inflating `tx_upper` to stretch `pause_until`.
4. **Guaranteed Freeze Expiry & Non-Custodial Arbitration:** Arbitrator authority (`ResolveDispute`) strictly requires `tx_upper < pause_until` and enforces direct payout (`>= amount_lovelace`) to either `buyer` or `supplier` (an arbitrator can never divert funds to a third address). Once `tx_lower >= pause_until`, `Claim` resumes automatically for the supplier.
5. **Anti Double-Satisfaction & Anti-Dusting:** `single_script_input` forbids batching multiple Aequitas inputs in one transaction, and `valid_continuation` rejects foreign token dusting, stake-credential swapping, or reference-script injection.
6. **Parameterized Settings Trust Root:** `settings_policy` and `settings_token_name` are deployment parameters, preventing fake Settings reference-input injection.

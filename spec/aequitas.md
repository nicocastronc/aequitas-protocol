# Aequitas Protocol Specification

## Overview

**Aequitas** is a B2B supplier settlement protocol on Cardano enforcing **symmetric dispute balance** through mandatory delivery proofs and a **time-bounded, non-chainable dispute freeze**.

A **buyer** locks tranche funds at the `aequitas` script address specifying a **supplier**, a neutral **arbitrator**, a `delivery_deadline`, a `review_window_ms`, and a `max_pause_duration_ms`.

1. The **supplier** must submit a cryptographic delivery proof (`proof_hash`, e.g., SHA-256 of a signed delivery receipt or compliance log) before `delivery_deadline`. If no proof is anchored in time, the **buyer** reclaims 100% of the funds via `ReclaimExpired`.
2. Submitting proof opens an inspection window (`claimable_after`). If an operational or quality defect is found, the **buyer** may trigger a one-time `Pause`, freezing settlement until `pause_until = now + max_pause_duration_ms` and permanently setting `pause_used = True`.
3. Strictly while the pause is active (`now < pause_until`), the pre-agreed **arbitrator** may execute `ResolveDispute` to either refund the buyer or release funds to the supplier.
4. Once `claimable_after` is reached (when unpaused) OR `pause_until` expires without arbitrator reversal, the **supplier** can unilaterally execute `Claim`, provided the global [`contracts-library`](https://github.com/input-output-hk/contracts-library) **Settings** reference input is live (`pause_protocol == False`).

## Actors

| Actor | Role |
|---|---|
| Buyer | Funds the payment tranche; reclaims funds if no delivery proof arrives by `delivery_deadline`, or triggers a single bounded `Pause` after proof submission. |
| Supplier | Anchors cryptographic delivery proof (`SubmitProof`) and claims payment (`Claim`) after the review window or expired pause. |
| Arbitrator | Neutral mediator (or 2-of-3 multisig key) fixed in the datum; settles active disputes (`ResolveDispute`) strictly before `pause_until`. |
| Protocol Admin | Governs the `contracts-library` `Settings` instance (`pause_protocol` global emergency switch). |

## State & Types

### `AequitasDatum`

| Field | Type | Description |
|---|---|---|
| `buyer` | `VerificationKeyHash` | Buyer's payment key hash. |
| `supplier` | `VerificationKeyHash` | Supplier's payment key hash. |
| `arbitrator` | `VerificationKeyHash` | Neutral arbitrator's verification key hash. |
| `amount_lovelace` | `Int` | Locked tranche principal in lovelace. |
| `delivery_deadline` | `Int` | POSIX timestamp (ms) by which delivery proof must be anchored. |
| `review_window_ms` | `Int` | Buyer inspection window (ms) following proof submission. |
| `max_pause_duration_ms` | `Int` | Maximum duration (ms) of the single allowed dispute freeze. |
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

## Validator Rules (`aequitas`)

Parameters:
- `settings_policy: PolicyId` — Policy ID of the `contracts-library` Settings NFT.
- `settings_token_name: AssetName` — Asset name of the Settings NFT.

| Action | Required Signer | Validity Range & State Conditions | Output / Transition |
|---|---|---|---|
| `SubmitProof` | `supplier` | `proof_hash == None`, non-empty hash, `tx.upper_bound <= delivery_deadline` | Continuing UTxO at same script address preserving lovelace & commercial terms, `proof_hash = Some(hash)`, `claimable_after = tx.upper_bound + review_window_ms`. |
| `ReclaimExpired` | `buyer` | `proof_hash == None`, `tx.lower_bound > delivery_deadline` | Full locked principal returned to `buyer`. |
| `Pause` | `buyer` | `proof_hash != None`, `pause_used == False` | Continuing UTxO at same script address preserving lovelace & commercial terms, `pause_used = True`, `pause_until = Some(tx.upper_bound + max_pause_duration_ms)`. |
| `ResolveDispute` | `arbitrator` | `pause_until == Some(t)`, `tx.upper_bound < t` | At least `amount_lovelace` paid to `supplier` (if `release_to_supplier`) or `buyer` (otherwise). |
| `Claim` | `supplier` | Reference input holds Settings NFT with `pause_protocol == False`; `proof_hash != None`; AND (`(pause_until == None && tx.lower_bound >= claimable_after)` OR `(pause_until == Some(t) && tx.lower_bound >= t)`) | Locked principal released to `supplier`. |

## Security Invariants

1. **Proof Before Payout:** `Claim` is unreachable while `proof_hash == None`. Missing `delivery_deadline` enables `ReclaimExpired` by the buyer.
2. **Single Non-Chainable Freeze (Anti-Griefing):** `Pause` requires `pause_used == False` and sets `pause_used = True`. A buyer can never chain multiple freezes to lock supplier working capital indefinitely.
3. **Guaranteed Freeze Expiry:** Every `Pause` computes a bounded `pause_until` from the transaction's upper validity bound. Once `tx.lower_bound >= pause_until`, arbitrator authority expires and supplier `Claim` rights resume automatically.
4. **Value & Term Preservation:** State-continuing transitions (`SubmitProof`, `Pause`) verify that commercial parameters and locked lovelace remain intact at the exact validator script address.
5. **Parameterized Settings Trust Root:** `settings_policy` and `settings_token_name` are compile/deployment parameters, preventing fake Settings reference-input injection.

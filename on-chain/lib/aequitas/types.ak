use cardano/address.{Credential}

/// Maximum allowed transaction validity range span (15 minutes in ms) for
/// actions that derive future deadlines (`SubmitProof` and `Pause`).
/// Prevents a malicious actor from stretching `claimable_after` or `pause_until`
/// by submitting a transaction with a far-future upper validity bound.
pub const max_tx_validity_ms: Int = 900_000

/// Expected length in bytes of a SHA-256 / Blake2b-256 delivery commitment hash.
pub const expected_proof_hash_len: Int = 32

/// Compiled protocol-level hard ceiling on any single bounded dispute pause
/// (30 days in ms). Even if a buyer sets a larger `max_pause_duration_ms` in
/// the datum when funding, `Pause` clamps the freeze duration to this hard cap.
pub const hard_max_pause_ms: Int = 2_592_000_000

/// Inline datum for an Aequitas B2B payment tranche.
///
/// Actor fields use `Credential` (`VerificationKey` or `Script`) and are
/// verified through `contracts_library/authorization.is_authorized`, allowing
/// native composition with standard wallets, multisigs, DAOs, or
/// ContractsLibrary Smart Wallets.
pub type AequitasDatum {
  /// Paying company credential.
  buyer: Credential,
  /// Beneficiary supplier credential.
  supplier: Credential,
  /// Pre-agreed neutral mediator (or 2-of-3 multisig / DAO script credential).
  arbitrator: Credential,
  /// Protected payment principal in lovelace.
  amount_lovelace: Int,
  /// POSIX timestamp (ms) by which the supplier must anchor `proof_hash`.
  delivery_deadline: Int,
  /// Buyer inspection window (ms) opened upon `SubmitProof`.
  review_window_ms: Int,
  /// Maximum duration (ms) of the single allowed bounded dispute freeze.
  max_pause_duration_ms: Int,
  /// `None` until delivery; `Some(32-byte hash)` after `SubmitProof`.
  proof_hash: Option<ByteArray>,
  /// POSIX timestamp (ms) after which unpaused `Claim` is permitted.
  claimable_after: Int,
  /// `False` initially; permanently becomes `True` after one `Pause`.
  pause_used: Bool,
  /// `None` unless paused; `Some(expiry_ms)` when a freeze is active.
  pause_until: Option<Int>,
}

/// Actions supported by the `aequitas` spending validator.
pub type AequitasRedeemer {
  /// Supplier anchors a 32-byte delivery evidence hash before `delivery_deadline`.
  SubmitProof { proof_hash: ByteArray }
  /// Buyer reclaims 100% of principal if `delivery_deadline` passed with no proof.
  ReclaimExpired
  /// Buyer triggers a one-time bounded freeze during the inspection window.
  Pause
  /// Arbitrator settles an active dispute before `pause_until` expires.
  ResolveDispute { release_to_supplier: Bool }
  /// Supplier claims principal after `claimable_after` (unpaused) or `pause_until` (expired freeze).
  Claim
}

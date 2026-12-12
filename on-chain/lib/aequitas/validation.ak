use aequitas/types.{
  AequitasDatum, expected_proof_hash_len, hard_max_pause_ms, max_tx_validity_ms,
}
use aiken/collection/list
use aiken/interval.{Finite, Interval, IntervalBound, is_empty}
use aiken/primitive/bytearray
use cardano/address.{Address, Credential}
use cardano/assets
use cardano/transaction.{InlineDatum, Input, Output, Transaction, ValidityRange}
use contracts_library/authorization

/// Sanity checks over commercial terms stored in `AequitasDatum`.
pub fn datum_well_formed(datum: AequitasDatum) -> Bool {
  and {
    datum.amount_lovelace > 0,
    datum.review_window_ms > 0,
    datum.max_pause_duration_ms > 0,
  }
}

/// Extract the effective inclusive lower bound (POSIX ms) of a non-empty
/// validity range. Fails if the lower bound is infinite or the range is empty.
pub fn inclusive_lower_ms(range: ValidityRange) -> Int {
  expect !is_empty(range)
  let Interval { lower_bound: IntervalBound { bound_type, is_inclusive }, .. } =
    range
  expect Finite(lower) = bound_type
  if is_inclusive {
    lower
  } else {
    lower + 1
  }
}

/// Extract the effective inclusive upper bound (POSIX ms) of a non-empty
/// validity range. Handles Plutus V3 semi-open `[lower, upper)` ranges
/// (`is_inclusive == False` -> `upper - 1`) as well as closed `[lower, upper]`
/// intervals (`is_inclusive == True` -> `upper`).
pub fn inclusive_upper_ms(range: ValidityRange) -> Int {
  expect !is_empty(range)
  let Interval { upper_bound: IntervalBound { bound_type, is_inclusive }, .. } =
    range
  expect Finite(upper) = bound_type
  if is_inclusive {
    upper
  } else {
    upper - 1
  }
}

/// Require both bounds of `validity_range` to be finite and within
/// `max_tx_validity_ms` of each other, returning `(lower_ms, upper_bound_ms)`.
/// Uses the raw `Finite(upper)` bound (mirroring `contracts_library/settings`)
/// so off-chain `validity({ from, until })` slot boundaries match verbatim.
pub fn bounded_validity_window(range: ValidityRange) -> (Int, Int) {
  let lower = inclusive_lower_ms(range)
  expect Finite(upper) = range.upper_bound.bound_type
  expect upper >= lower
  expect upper - lower <= max_tx_validity_ms
  (lower, upper)
}

/// Prevent double-satisfaction across all actions by allowing at most one
/// input sharing this validator's payment credential per transaction.
pub fn single_script_input(inputs: List<Input>, own_address: Address) -> Bool {
  let script_inputs =
    list.count(
      inputs,
      fn(input) {
        input.output.address.payment_credential == own_address.payment_credential
      },
    )
  script_inputs == 1
}

/// Ensure a state-continuing transition (`SubmitProof` or `Pause`) produces
/// a single clean output back to the exact same `own_input.address` (preserving
/// both payment and stake credentials), carrying pure ADA (no spam tokens, no
/// reference script), preserving locked lovelace, and matching `expected_datum`.
pub fn valid_continuation(
  outputs: List<Output>,
  own_input: Output,
  min_principal: Int,
  expected_datum: AequitasDatum,
) -> Bool {
  let script_outputs =
    list.filter(
      outputs,
      fn(output) {
        output.address.payment_credential == own_input.address.payment_credential
      },
    )
  expect [continuing] = script_outputs
  let input_lovelace = assets.lovelace_of(own_input.value)
  let out_lovelace = assets.lovelace_of(continuing.value)
  let expected_data: Data = expected_datum
  and {
    continuing.address == own_input.address,
    continuing.reference_script == None,
    list.length(assets.flatten(continuing.value)) == 1,
    out_lovelace >= min_principal,
    out_lovelace >= input_lovelace,
    continuing.datum == InlineDatum(expected_data),
  }
}

/// Total lovelace paid to clean outputs controlled by `recipient` credential.
pub fn lovelace_paid_to(outputs: List<Output>, recipient: Credential) -> Int {
  list.foldl(
    outputs,
    0,
    fn(output, acc) {
      if
      output.address.payment_credential == recipient && output.reference_script == None{
      
        acc + assets.lovelace_of(output.value)
      } else {
        acc
      }
    },
  )
}

/// Minimum payout required on terminal exits: at least `max(datum.amount_lovelace,
/// actual lovelace locked in own_input)` so neither an arbitrator nor any signer
/// can skim excess ADA deposited in the tranche UTxO.
pub fn required_payout_lovelace(datum: AequitasDatum, own_input: Output) -> Int {
  let input_lovelace = assets.lovelace_of(own_input.value)
  if input_lovelace > datum.amount_lovelace {
    input_lovelace
  } else {
    datum.amount_lovelace
  }
}

/// Validate `SubmitProof { proof_hash }`.
pub fn validate_submit_proof(
  datum: AequitasDatum,
  proof_hash: ByteArray,
  own_input: Output,
  tx: Transaction,
) -> Bool {
  let Transaction {
    outputs,
    validity_range,
    extra_signatories,
    withdrawals,
    ..
  } = tx

  let (_tx_lower, tx_upper) = bounded_validity_window(validity_range)
  let expected_datum =
    AequitasDatum {
      ..datum,
      proof_hash: Some(proof_hash),
      claimable_after: tx_upper + datum.review_window_ms,
      pause_used: False,
      pause_until: None,
    }

  and {
    datum_well_formed(datum),
    authorization.is_authorized(datum.supplier, extra_signatories, withdrawals),
    datum.proof_hash == None,
    !datum.pause_used,
    datum.pause_until == None,
    bytearray.length(proof_hash) == expected_proof_hash_len,
    tx_upper <= datum.delivery_deadline,
    valid_continuation(outputs, own_input, datum.amount_lovelace, expected_datum),
  }
}

/// Validate `ReclaimExpired`.
pub fn validate_reclaim_expired(
  datum: AequitasDatum,
  own_input: Output,
  tx: Transaction,
) -> Bool {
  let Transaction {
    outputs,
    validity_range,
    extra_signatories,
    withdrawals,
    ..
  } = tx
  let tx_lower = inclusive_lower_ms(validity_range)
  let required_payout = required_payout_lovelace(datum, own_input)

  and {
    datum_well_formed(datum),
    authorization.is_authorized(datum.buyer, extra_signatories, withdrawals),
    datum.proof_hash == None,
    tx_lower > datum.delivery_deadline,
    lovelace_paid_to(outputs, datum.buyer) >= required_payout,
  }
}

/// Validate `Pause` (the Fair-Hold one-time bounded freeze).
pub fn validate_pause(
  datum: AequitasDatum,
  own_input: Output,
  tx: Transaction,
) -> Bool {
  let Transaction {
    outputs,
    validity_range,
    extra_signatories,
    withdrawals,
    ..
  } = tx

  let (_tx_lower, tx_upper) = bounded_validity_window(validity_range)
  let effective_pause_ms =
    if datum.max_pause_duration_ms > hard_max_pause_ms {
      hard_max_pause_ms
    } else {
      datum.max_pause_duration_ms
    }
  let expected_datum =
    AequitasDatum {
      ..datum,
      pause_used: True,
      pause_until: Some(tx_upper + effective_pause_ms),
    }

  and {
    datum_well_formed(datum),
    authorization.is_authorized(datum.buyer, extra_signatories, withdrawals),
    datum.proof_hash != None,
    !datum.pause_used,
    datum.pause_until == None,
    tx_upper <= datum.claimable_after,
    valid_continuation(outputs, own_input, datum.amount_lovelace, expected_datum),
  }
}

/// Validate `ResolveDispute { release_to_supplier }`.
pub fn validate_resolve_dispute(
  datum: AequitasDatum,
  release_to_supplier: Bool,
  own_input: Output,
  tx: Transaction,
) -> Bool {
  let Transaction {
    outputs,
    validity_range,
    extra_signatories,
    withdrawals,
    ..
  } = tx

  expect Some(pause_expiry) = datum.pause_until
  let tx_upper = inclusive_upper_ms(validity_range)
  let recipient =
    if release_to_supplier {
      datum.supplier
    } else {
      datum.buyer
    }
  let required_payout = required_payout_lovelace(datum, own_input)

  and {
    datum_well_formed(datum),
    authorization.is_authorized(
      datum.arbitrator,
      extra_signatories,
      withdrawals,
    ),
    datum.proof_hash != None,
    datum.pause_used,
    tx_upper < pause_expiry,
    lovelace_paid_to(outputs, recipient) >= required_payout,
  }
}

/// Validate `Claim`.
pub fn validate_claim(
  datum: AequitasDatum,
  own_input: Output,
  tx: Transaction,
) -> Bool {
  let Transaction {
    outputs,
    validity_range,
    extra_signatories,
    withdrawals,
    ..
  } = tx

  let tx_lower = inclusive_lower_ms(validity_range)
  let window_unlocked =
    when datum.pause_until is {
      None -> !datum.pause_used && tx_lower >= datum.claimable_after
      Some(pause_expiry) -> {
        let effective_unlock =
          if pause_expiry > datum.claimable_after {
            pause_expiry
          } else {
            datum.claimable_after
          }
        datum.pause_used && tx_lower >= effective_unlock
      }
    }
  let required_payout = required_payout_lovelace(datum, own_input)

  and {
    datum_well_formed(datum),
    authorization.is_authorized(datum.supplier, extra_signatories, withdrawals),
    datum.proof_hash != None,
    window_unlocked,
    lovelace_paid_to(outputs, datum.supplier) >= required_payout,
  }
}

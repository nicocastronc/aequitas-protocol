use aequitas/types.{
  AequitasDatum, AequitasRedeemer, Claim, Pause, ReclaimExpired, ResolveDispute,
  SubmitProof, hard_max_pause_ms, max_tx_validity_ms,
}
use aequitas/validation.{
  single_script_input, validate_claim, validate_pause, validate_reclaim_expired,
  validate_resolve_dispute, validate_submit_proof,
}
use aiken/collection/list
use aiken/interval
use cardano/address.{Script, VerificationKey}
use cardano/assets.{AssetName, PolicyId}
use cardano/transaction.{InlineDatum, OutputReference, Transaction, placeholder}
use helpers.{
  arbitrator_vkh, attacker_vkh, base_funded_datum, buyer_vkh, default_deadline,
  default_max_pause, default_principal, default_review_window,
  mock_continuing_output, mock_output_reference, mock_payout_output,
  mock_tranche_input, sample_proof_hash, smart_wallet_script_hash, supplier_vkh,
  test_settings_policy, test_settings_token_name, with_settings,
}
use protocol_settings

// =============================================================================
// AEQUITAS PROTOCOL — B2B SUPPLIER SETTLEMENT WITH SYMMETRIC DISPUTE BALANCE
// =============================================================================
//
// Parameterized by a ContractsLibrary `Settings` NFT (`settings_policy`,
// `settings_token_name`). State-advancing transitions (`SubmitProof`, `Pause`)
// read the Settings UTxO as a reference input and refuse execution while
// `pause_protocol` is `True`. Terminal exit paths (`ReclaimExpired`,
// `ResolveDispute`, `Claim`) remain always enabled as a non-custodial escape
// hatch so no admin key can ever freeze user funds indefinitely.
//
// Actor permissions (`buyer`, `supplier`, `arbitrator`) delegate to
// `contracts_library/authorization.is_authorized`, supporting both regular
// verification keys and ContractsLibrary Smart Wallet / DAO script credentials.

validator aequitas(
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) {
  spend(
    opt_datum: Option<AequitasDatum>,
    redeemer: AequitasRedeemer,
    own_ref: OutputReference,
    tx: Transaction,
  ) {
    // 1. Require an inline datum and locate the UTxO being spent.
    expect Some(datum) = opt_datum
    expect Some(spent_input) =
      list.find(tx.inputs, fn(input) { input.output_reference == own_ref })
    let own_input = spent_input.output
    expect InlineDatum(_) = own_input.datum

    // 2. Anti double-satisfaction: at most one Aequitas script input per tx.
    expect single_script_input(tx.inputs, own_input.address)

    // 3. Dispatch deterministic state-machine action.
    //    Global Settings circuit breaker guards state-advancing transitions only;
    //    exit paths stay permissionlessly available even if Settings is paused.
    when redeemer is {
      SubmitProof { proof_hash } -> {
        let settings =
          protocol_settings.read(tx, settings_policy, settings_token_name)
        expect !settings.pause_protocol
        validate_submit_proof(datum, proof_hash, own_input, tx)
      }
      Pause -> {
        let settings =
          protocol_settings.read(tx, settings_policy, settings_token_name)
        expect !settings.pause_protocol
        validate_pause(datum, own_input, tx)
      }
      ReclaimExpired -> validate_reclaim_expired(datum, own_input, tx)
      ResolveDispute { release_to_supplier } ->
        validate_resolve_dispute(datum, release_to_supplier, own_input, tx)
      Claim -> validate_claim(datum, own_input, tx)
    }
  }

  else(_) {
    fail
  }
}

// =============================================================================
// UNIT & SECURITY TESTS (25 SCENARIOS)
// =============================================================================

fn run_aequitas(
  datum: AequitasDatum,
  redeemer: AequitasRedeemer,
  tx: Transaction,
) -> Bool {
  aequitas.spend(
    test_settings_policy,
    test_settings_token_name,
    Some(datum),
    redeemer,
    mock_output_reference(0),
    tx,
  )
}

fn proof_submitted_datum(claimable_after: Int) -> AequitasDatum {
  AequitasDatum {
    ..base_funded_datum(),
    proof_hash: Some(sample_proof_hash),
    claimable_after,
    pause_used: False,
    pause_until: None,
  }
}

fn paused_datum(claimable_after: Int, pause_until: Int) -> AequitasDatum {
  AequitasDatum {
    ..proof_submitted_datum(claimable_after),
    pause_used: True,
    pause_until: Some(pause_until),
  }
}

// 1. Supplier submits valid 32-byte SHA-256 proof before delivery_deadline.
test success_submit_proof_within_deadline() {
  let datum = base_funded_datum()
  let out_ref = mock_output_reference(0)
  let tx_lower = 500_000
  let tx_upper = 560_000
  let expected_next =
    proof_submitted_datum(tx_upper + default_review_window)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(expected_next, default_principal)],
      validity_range: interval.between(tx_lower, tx_upper),
      extra_signatories: [supplier_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, SubmitProof { proof_hash: sample_proof_hash }, tx)
}

// 2. Reject SubmitProof after delivery_deadline.
test fail_submit_proof_after_deadline() fail {
  let datum = base_funded_datum()
  let out_ref = mock_output_reference(0)
  let tx_lower = default_deadline - 10_000
  let tx_upper = default_deadline + 1
  let expected_next =
    proof_submitted_datum(tx_upper + default_review_window)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(expected_next, default_principal)],
      validity_range: interval.between(tx_lower, tx_upper),
      extra_signatories: [supplier_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, SubmitProof { proof_hash: sample_proof_hash }, tx)
}

// 3. Reject SubmitProof with non-32-byte digest.
test fail_submit_proof_invalid_hash_length() fail {
  let datum = base_funded_datum()
  let out_ref = mock_output_reference(0)
  let tx_lower = 500_000
  let tx_upper = 560_000
  let short_hash = #"deadbeef"
  let expected_next =
    AequitasDatum {
      ..datum,
      proof_hash: Some(short_hash),
      claimable_after: tx_upper + default_review_window,
    }

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(expected_next, default_principal)],
      validity_range: interval.between(tx_lower, tx_upper),
      extra_signatories: [supplier_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, SubmitProof { proof_hash: short_hash }, tx)
}

// 4. Happy path: Supplier claims payment after review window passes unpaused.
test success_claim_happy_path_after_review_window() {
  let claimable = 760_000
  let datum = proof_submitted_datum(claimable)
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.supplier, default_principal)],
      validity_range: interval.between(claimable, claimable + 60_000),
      extra_signatories: [supplier_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, Claim, tx)
}

// 5. Reject premature Claim before buyer's review window ends.
test fail_claim_before_review_window_ends() fail {
  let claimable = 760_000
  let datum = proof_submitted_datum(claimable)
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.supplier, default_principal)],
      validity_range: interval.between(claimable - 1, claimable + 60_000),
      extra_signatories: [supplier_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, Claim, tx)
}

// 6. Reject Claim if supplier never submitted delivery proof.
test fail_claim_without_delivery_proof() fail {
  let datum = base_funded_datum()
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.supplier, default_principal)],
      validity_range: interval.between(2_000_000, 2_060_000),
      extra_signatories: [supplier_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, Claim, tx)
}

// 7. Buyer reclaims 100% after delivery_deadline if no proof was submitted.
test success_reclaim_expired_when_no_proof() {
  let datum = base_funded_datum()
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.buyer, default_principal)],
      validity_range: interval.between(
        default_deadline + 1,
        default_deadline + 60_000,
      ),
      extra_signatories: [buyer_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, ReclaimExpired, tx)
}

// 8. Reject ReclaimExpired once supplier has already anchored delivery proof.
test fail_reclaim_expired_when_proof_already_submitted() fail {
  let datum = proof_submitted_datum(760_000)
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.buyer, default_principal)],
      validity_range: interval.between(
        default_deadline + 1,
        default_deadline + 60_000,
      ),
      extra_signatories: [buyer_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, ReclaimExpired, tx)
}

// 9. Buyer triggers one-time Fair-Hold Pause during the review window.
test success_pause_within_review_window() {
  let claimable = 760_000
  let datum = proof_submitted_datum(claimable)
  let out_ref = mock_output_reference(0)
  let tx_lower = 600_000
  let tx_upper = 650_000
  let expected_paused = paused_datum(claimable, tx_upper + default_max_pause)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(expected_paused, default_principal)],
      validity_range: interval.between(tx_lower, tx_upper),
      extra_signatories: [buyer_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, Pause, tx)
}

// 10. Reject Supplier Claim while the bounded Pause is active.
test fail_pause_blocks_claim_while_active() fail {
  let claimable = 760_000
  let pause_expiry = 1_250_000
  let datum = paused_datum(claimable, pause_expiry)
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.supplier, default_principal)],
      validity_range: interval.between(pause_expiry - 10_000, pause_expiry + 10_000),
      extra_signatories: [supplier_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, Claim, tx)
}

// 11. Anti-Griefing Invariant: Buyer cannot chain a second Pause!
test fail_double_pause_rejected() fail {
  let claimable = 1_500_000
  let first_expiry = 1_250_000
  let datum = paused_datum(claimable, first_expiry)
  let out_ref = mock_output_reference(0)
  let tx_lower = 900_000
  let tx_upper = 950_000
  let second_paused = paused_datum(claimable, tx_upper + default_max_pause)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(second_paused, default_principal)],
      validity_range: interval.between(tx_lower, tx_upper),
      extra_signatories: [buyer_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, Pause, tx)
}

// 12. Security Exploit Defense: Reject Pause with inflated tx validity window
//     attempting to stretch pause_until far into the future.
test fail_pause_with_inflated_validity_window() fail {
  let claimable = 50_000_000
  let datum = proof_submitted_datum(claimable)
  let out_ref = mock_output_reference(0)
  let tx_lower = 600_000
  // Span of 5,000,000 ms exceeds max_tx_validity_ms (900,000 ms)
  let inflated_upper = 5_600_000
  let stretched_paused =
    paused_datum(claimable, inflated_upper + default_max_pause)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(stretched_paused, default_principal)],
      validity_range: interval.between(tx_lower, inflated_upper),
      extra_signatories: [buyer_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, Pause, tx)
}

// 13. Fair-Hold Guarantee: Once pause_until expires with no resolution,
//     Supplier unilaterally claims payment!
test success_claim_after_pause_expires() {
  let claimable = 760_000
  let pause_expiry = 1_250_000
  let datum = paused_datum(claimable, pause_expiry)
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.supplier, default_principal)],
      validity_range: interval.between(pause_expiry, pause_expiry + 60_000),
      extra_signatories: [supplier_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, Claim, tx)
}

// 14. Arbitrator refunds Buyer during active dispute pause.
test success_arbitrator_refunds_buyer_during_pause() {
  let claimable = 760_000
  let pause_expiry = 1_250_000
  let datum = paused_datum(claimable, pause_expiry)
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.buyer, default_principal)],
      validity_range: interval.between(1_000_000, pause_expiry - 1),
      extra_signatories: [arbitrator_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, ResolveDispute { release_to_supplier: False }, tx)
}

// 15. Arbitrator releases to Supplier during active dispute pause.
test success_arbitrator_releases_to_supplier_during_pause() {
  let claimable = 760_000
  let pause_expiry = 1_250_000
  let datum = paused_datum(claimable, pause_expiry)
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.supplier, default_principal)],
      validity_range: interval.between(1_000_000, pause_expiry - 1),
      extra_signatories: [arbitrator_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, ResolveDispute { release_to_supplier: True }, tx)
}

// 16. Security Exploit Defense: Rogue Arbitrator cannot divert funds to themselves!
test fail_arbitrator_steals_funds_in_resolve_dispute() fail {
  let claimable = 760_000
  let pause_expiry = 1_250_000
  let datum = paused_datum(claimable, pause_expiry)
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [
        mock_payout_output(VerificationKey(attacker_vkh), default_principal),
      ],
      validity_range: interval.between(1_000_000, pause_expiry - 1),
      extra_signatories: [arbitrator_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, ResolveDispute { release_to_supplier: False }, tx)
}

// 17. Reject Arbitrator intervention after pause_until has expired.
test fail_arbitrator_after_pause_expired() fail {
  let claimable = 760_000
  let pause_expiry = 1_250_000
  let datum = paused_datum(claimable, pause_expiry)
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.buyer, default_principal)],
      validity_range: interval.between(pause_expiry - 1_000, pause_expiry),
      extra_signatories: [arbitrator_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, ResolveDispute { release_to_supplier: False }, tx)
}

// 18. ContractsLibrary Settings Integration: Global pause_protocol blocks SubmitProof.
test fail_submit_proof_when_protocol_settings_paused() fail {
  let datum = base_funded_datum()
  let out_ref = mock_output_reference(0)
  let tx_lower = 500_000
  let tx_upper = 560_000
  let expected_next =
    proof_submitted_datum(tx_upper + default_review_window)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(expected_next, default_principal)],
      validity_range: interval.between(tx_lower, tx_upper),
      extra_signatories: [supplier_vkh],
    }
      |> with_settings(True)

  run_aequitas(datum, SubmitProof { proof_hash: sample_proof_hash }, tx)
}

// 19. Security Exploit Defense: Reject spending two Aequitas script UTxOs in one tx
//     (anti double-satisfaction).
test fail_double_satisfaction_two_script_inputs() fail {
  let claimable = 760_000
  let datum = proof_submitted_datum(claimable)
  let ref0 = mock_output_reference(0)
  let ref1 = mock_output_reference(1)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [
        mock_tranche_input(ref0, datum, default_principal),
        mock_tranche_input(ref1, datum, default_principal),
      ],
      outputs: [mock_payout_output(datum.supplier, default_principal)],
      validity_range: interval.between(claimable, claimable + 60_000),
      extra_signatories: [supplier_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, Claim, tx)
}

// 20. ContractsLibrary Pluggable Authorization: Buyer as a Smart Wallet / DAO
//     Script credential triggers Pause via withdraw-0 authorization!
test success_smart_wallet_script_authorization() {
  let smart_buyer = Script(smart_wallet_script_hash)
  let claimable = 760_000
  let datum =
    AequitasDatum { ..proof_submitted_datum(claimable), buyer: smart_buyer }
  let out_ref = mock_output_reference(0)
  let tx_lower = 600_000
  let tx_upper = 650_000
  let expected_paused =
    AequitasDatum {
      ..datum,
      pause_used: True,
      pause_until: Some(tx_upper + default_max_pause),
    }

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(expected_paused, default_principal)],
      validity_range: interval.between(tx_lower, tx_upper),
      withdrawals: [Pair(smart_buyer, 0)],
    }
      |> with_settings(False)

  run_aequitas(datum, Pause, tx)
}

// 21. ContractsLibrary Settings Integration: Global pause_protocol blocks Pause.
test fail_pause_when_protocol_settings_paused() fail {
  let claimable = 760_000
  let datum = proof_submitted_datum(claimable)
  let out_ref = mock_output_reference(0)
  let tx_lower = 600_000
  let tx_upper = 650_000
  let expected_paused = paused_datum(claimable, tx_upper + default_max_pause)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(expected_paused, default_principal)],
      validity_range: interval.between(tx_lower, tx_upper),
      extra_signatories: [buyer_vkh],
    }
      |> with_settings(True)

  run_aequitas(datum, Pause, tx)
}

// 22. Non-Custodial Escape Hatch: Supplier can still Claim even when Settings is paused!
test success_claim_escape_hatch_when_settings_paused() {
  let claimable = 760_000
  let datum = proof_submitted_datum(claimable)
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.supplier, default_principal)],
      validity_range: interval.between(claimable, claimable + 60_000),
      extra_signatories: [supplier_vkh],
    }
      |> with_settings(True)

  run_aequitas(datum, Claim, tx)
}

// 23. Non-Custodial Escape Hatch: Buyer can still ReclaimExpired when Settings is paused!
test success_reclaim_escape_hatch_when_settings_paused() {
  let datum = base_funded_datum()
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.buyer, default_principal)],
      validity_range: interval.between(
        default_deadline + 1,
        default_deadline + 60_000,
      ),
      extra_signatories: [buyer_vkh],
    }
      |> with_settings(True)

  run_aequitas(datum, ReclaimExpired, tx)
}

// 24. Security Exploit Defense: Arbitrator cannot skim excess ADA locked in the UTxO
//     above datum.amount_lovelace.
test fail_arbitrator_skims_excess_utxo_lovelace() fail {
  let claimable = 760_000
  let pause_expiry = 1_250_000
  let datum = paused_datum(claimable, pause_expiry)
  let out_ref = mock_output_reference(0)
  // UTxO actually holds 60 ADA while datum.amount_lovelace is 50 ADA
  let actual_utxo_lovelace = default_principal + 10_000_000

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, actual_utxo_lovelace)],
      // Arbitrator only pays Buyer 50 ADA and tries to pocket 10 ADA
      outputs: [
        mock_payout_output(datum.buyer, default_principal),
        mock_payout_output(VerificationKey(arbitrator_vkh), 10_000_000),
      ],
      validity_range: interval.between(1_000_000, pause_expiry - 1),
      extra_signatories: [arbitrator_vkh],
    }

  run_aequitas(datum, ResolveDispute { release_to_supplier: False }, tx)
}

// 25. Security Exploit Defense: Short pause expiry cannot unlock Claim earlier
//     than the original review window (`claimable_after`).
test fail_claim_before_claimable_after_when_short_pause_expires() fail {
  let claimable = 1_000_000
  // Short pause expires at 850_000, earlier than claimable_after (1_000_000)
  let short_pause_expiry = 850_000
  let datum = paused_datum(claimable, short_pause_expiry)
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.supplier, default_principal)],
      validity_range: interval.between(
        short_pause_expiry,
        short_pause_expiry + 30_000,
      ),
      extra_signatories: [supplier_vkh],
    }

  run_aequitas(datum, Claim, tx)
}

// 26. Boundary Pair (Positive): Pause with exact max_tx_validity_ms (900,000 ms) passes.
test success_pause_at_exact_max_validity_span() {
  let claimable = 2_000_000
  let datum = proof_submitted_datum(claimable)
  let out_ref = mock_output_reference(0)
  let tx_lower = 600_000
  let tx_upper = tx_lower + max_tx_validity_ms
  let expected_paused = paused_datum(claimable, tx_upper + default_max_pause)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(expected_paused, default_principal)],
      validity_range: interval.between(tx_lower, tx_upper),
      extra_signatories: [buyer_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, Pause, tx)
}

// 27. Boundary Pair (Negative): Pause with max_tx_validity_ms + 1 (900,001 ms) fails.
test fail_pause_at_max_validity_plus_one() fail {
  let claimable = 2_000_000
  let datum = proof_submitted_datum(claimable)
  let out_ref = mock_output_reference(0)
  let tx_lower = 600_000
  let tx_upper = tx_lower + max_tx_validity_ms + 1
  let expected_paused = paused_datum(claimable, tx_upper + default_max_pause)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(expected_paused, default_principal)],
      validity_range: interval.between(tx_lower, tx_upper),
      extra_signatories: [buyer_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, Pause, tx)
}

// 28. Security: Pause rejected after buyer's inspection window (`claimable_after`) closes.
test fail_pause_after_review_window_closes() fail {
  let claimable = 760_000
  let datum = proof_submitted_datum(claimable)
  let out_ref = mock_output_reference(0)
  let tx_lower = claimable - 10_000
  let tx_upper = claimable + 1
  let expected_paused = paused_datum(claimable, tx_upper + default_max_pause)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(expected_paused, default_principal)],
      validity_range: interval.between(tx_lower, tx_upper),
      extra_signatories: [buyer_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, Pause, tx)
}

// 29. Security: Pause rejected before supplier submits delivery commitment.
test fail_pause_before_proof_submitted() fail {
  let datum = base_funded_datum()
  let out_ref = mock_output_reference(0)
  let tx_lower = 500_000
  let tx_upper = 550_000
  let expected_paused =
    AequitasDatum {
      ..datum,
      pause_used: True,
      pause_until: Some(tx_upper + default_max_pause),
    }

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(expected_paused, default_principal)],
      validity_range: interval.between(tx_lower, tx_upper),
      extra_signatories: [buyer_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, Pause, tx)
}

// 30. Security: ResolveDispute rejected when no active Pause exists.
test fail_resolve_dispute_without_active_pause() fail {
  let datum = proof_submitted_datum(760_000)
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.buyer, default_principal)],
      validity_range: interval.between(600_000, 650_000),
      extra_signatories: [arbitrator_vkh],
    }

  run_aequitas(datum, ResolveDispute { release_to_supplier: False }, tx)
}

// 31. Security: ReclaimExpired rejected before delivery_deadline has passed.
test fail_reclaim_expired_before_deadline() fail {
  let datum = base_funded_datum()
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.buyer, default_principal)],
      validity_range: interval.between(default_deadline, default_deadline + 60_000),
      extra_signatories: [buyer_vkh],
    }

  run_aequitas(datum, ReclaimExpired, tx)
}

// 32. Security: SubmitProof cannot overwrite an already-anchored proof hash.
test fail_submit_proof_overwrite_existing() fail {
  let datum = proof_submitted_datum(760_000)
  let out_ref = mock_output_reference(0)
  let tx_lower = 500_000
  let tx_upper = 550_000
  let expected_next = proof_submitted_datum(tx_upper + default_review_window)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(expected_next, default_principal)],
      validity_range: interval.between(tx_lower, tx_upper),
      extra_signatories: [supplier_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, SubmitProof { proof_hash: sample_proof_hash }, tx)
}

// 33. Authorization: Claim rejected when signed by non-supplier (attacker/buyer).
test fail_claim_wrong_signer() fail {
  let claimable = 760_000
  let datum = proof_submitted_datum(claimable)
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.supplier, default_principal)],
      validity_range: interval.between(claimable, claimable + 60_000),
      extra_signatories: [buyer_vkh],
    }

  run_aequitas(datum, Claim, tx)
}

// 34. Authorization: Pause rejected when signed by supplier instead of buyer.
test fail_pause_wrong_signer_supplier() fail {
  let claimable = 760_000
  let datum = proof_submitted_datum(claimable)
  let out_ref = mock_output_reference(0)
  let tx_lower = 600_000
  let tx_upper = 650_000
  let expected_paused = paused_datum(claimable, tx_upper + default_max_pause)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(expected_paused, default_principal)],
      validity_range: interval.between(tx_lower, tx_upper),
      extra_signatories: [supplier_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, Pause, tx)
}

// 35. Authorization: ResolveDispute rejected when signed by buyer instead of arbitrator.
test fail_resolve_dispute_wrong_signer() fail {
  let claimable = 760_000
  let pause_expiry = 1_250_000
  let datum = paused_datum(claimable, pause_expiry)
  let out_ref = mock_output_reference(0)

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_payout_output(datum.buyer, default_principal)],
      validity_range: interval.between(1_000_000, pause_expiry - 1),
      extra_signatories: [buyer_vkh],
    }

  run_aequitas(datum, ResolveDispute { release_to_supplier: False }, tx)
}

// 36. Continuation Integrity: Reject tampering with arbitrator or reducing ADA in SubmitProof.
test fail_submit_proof_tampered_arbitrator() fail {
  let datum = base_funded_datum()
  let out_ref = mock_output_reference(0)
  let tx_lower = 500_000
  let tx_upper = 560_000
  let tampered_next =
    AequitasDatum {
      ..proof_submitted_datum(tx_upper + default_review_window),
      arbitrator: VerificationKey(attacker_vkh),
    }

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(tampered_next, default_principal)],
      validity_range: interval.between(tx_lower, tx_upper),
      extra_signatories: [supplier_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, SubmitProof { proof_hash: sample_proof_hash }, tx)
}

// 37. Compiled Hard Cap: Even if a buyer funded a datum with a 100-year max_pause_duration_ms,
//     Pause clamps `pause_until` to `tx_upper + hard_max_pause_ms` (30 days).
test success_pause_clamps_excessive_datum_max_pause_to_hard_cap() {
  let claimable = 760_000
  let hundred_years_ms = 3_153_600_000_000
  let datum =
    AequitasDatum {
      ..proof_submitted_datum(claimable),
      max_pause_duration_ms: hundred_years_ms,
    }
  let out_ref = mock_output_reference(0)
  let tx_lower = 600_000
  let tx_upper = 650_000
  let expected_clamped =
    AequitasDatum {
      ..datum,
      pause_used: True,
      pause_until: Some(tx_upper + hard_max_pause_ms),
    }

  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_tranche_input(out_ref, datum, default_principal)],
      outputs: [mock_continuing_output(expected_clamped, default_principal)],
      validity_range: interval.between(tx_lower, tx_upper),
      extra_signatories: [buyer_vkh],
    }
      |> with_settings(False)

  run_aequitas(datum, Pause, tx)
}

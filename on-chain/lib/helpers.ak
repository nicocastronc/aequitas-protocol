use aequitas/types.{AequitasDatum}
use cardano/address.{Address, Credential, Script, VerificationKey}
use cardano/assets.{add, from_lovelace}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction,
}
use contracts_library/settings/types as settings_types
use protocol_settings.{ProtocolSettings}

pub const test_script_hash =
  #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

pub const test_settings_policy =
  #"11111111111111111111111111111111111111111111111111111111"

pub const test_settings_token_name = "settings"

pub const buyer_vkh =
  #"22222222222222222222222222222222222222222222222222222222"

pub const supplier_vkh =
  #"33333333333333333333333333333333333333333333333333333333"

pub const arbitrator_vkh =
  #"44444444444444444444444444444444444444444444444444444444"

pub const attacker_vkh =
  #"99999999999999999999999999999999999999999999999999999999"

pub const smart_wallet_script_hash =
  #"55555555555555555555555555555555555555555555555555555555"

/// 32-byte SHA-256 mock hash representing an ALCOA+ / delivery evidence digest.
pub const sample_proof_hash =
  #"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"

pub const default_principal = 50_000_000

pub const default_deadline = 1_000_000

pub const default_review_window = 200_000

pub const default_max_pause = 600_000

pub fn script_address() -> Address {
  address.from_script(test_script_hash)
}

pub fn cred_address(cred: Credential) -> Address {
  when cred is {
    VerificationKey(vkh) -> address.from_verification_key(vkh)
    Script(sh) -> address.from_script(sh)
  }
}

pub fn base_funded_datum() -> AequitasDatum {
  AequitasDatum {
    buyer: VerificationKey(buyer_vkh),
    supplier: VerificationKey(supplier_vkh),
    arbitrator: VerificationKey(arbitrator_vkh),
    amount_lovelace: default_principal,
    delivery_deadline: default_deadline,
    review_window_ms: default_review_window,
    max_pause_duration_ms: default_max_pause,
    proof_hash: None,
    claimable_after: 0,
    pause_used: False,
    pause_until: None,
  }
}

pub fn mock_output_reference(index: Int) -> OutputReference {
  OutputReference {
    transaction_id: #"0000000000000000000000000000000000000000000000000000000000000000",
    output_index: index,
  }
}

pub fn mock_tranche_input(
  out_ref: OutputReference,
  datum: AequitasDatum,
  lovelace: Int,
) -> Input {
  let d: Data = datum
  Input {
    output_reference: out_ref,
    output: Output {
      address: script_address(),
      value: from_lovelace(lovelace),
      datum: InlineDatum(d),
      reference_script: None,
    },
  }
}

pub fn mock_continuing_output(datum: AequitasDatum, lovelace: Int) -> Output {
  let d: Data = datum
  Output {
    address: script_address(),
    value: from_lovelace(lovelace),
    datum: InlineDatum(d),
    reference_script: None,
  }
}

pub fn mock_payout_output(recipient: Credential, lovelace: Int) -> Output {
  Output {
    address: cred_address(recipient),
    value: from_lovelace(lovelace),
    datum: NoDatum,
    reference_script: None,
  }
}

/// The Settings UTxO as a reference input: the settings NFT plus ADA, with
/// `pause_protocol` as the current value.
pub fn mock_settings_input(pause_protocol: Bool) -> Input {
  let current: Data = ProtocolSettings { pause_protocol }
  Input {
    output_reference: mock_output_reference(99),
    output: Output {
      address: address.from_script(test_settings_policy),
      value: from_lovelace(2_000_000)
        |> add(test_settings_policy, test_settings_token_name, 1),
      datum: InlineDatum(
        settings_types.SettingsDatum { current, next: None, next_apply: None },
      ),
      reference_script: None,
    },
  }
}

/// Attach the ContractsLibrary Settings UTxO as a reference input.
pub fn with_settings(tx: Transaction, pause_protocol: Bool) -> Transaction {
  Transaction { ..tx, reference_inputs: [mock_settings_input(pause_protocol)] }
}

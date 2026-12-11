import type { SettingsDeployment } from "aequitas-off-chain";
import deployedSettings from "../../off-chain/settings.json";

// Single source of truth: imports the live Preprod Settings deployment directly
// from ../off-chain/settings.json so CLI and Frontend never drift.
export const PREPROD_SETTINGS_DEPLOYMENT: SettingsDeployment = deployedSettings;

export const PREPROD_IDENTIFIERS = {
  settingsPolicyId: "5e34d80c45e2744833f32136c5588cf5f77b04e292eb61f1544d5a04",
  settingsTokenName: "73657474696e6773",
  settingsScriptAddress:
    "addr_test1wp0rfkqvgh38gjpn7vsnd32c3n6lw7cyu2fwkc0323x45pq9a3h2w",
  aequitasScriptHash:
    "ec5a2aeea82c95ef1ebe630757c0653037932d6999a7e468f2f56278",
  aequitasScriptAddress:
    "addr_test1wrk952hw4qkftmc7he3sw47qv5cr0yeddxv60erg7t6ky7qkk8tse",
} as const;

export const VERIFIED_PREPROD_TXS = [
  {
    step: "1. Launch ContractsLibrary Settings",
    role: "Protocol Admin",
    txHash: "16e627894a0dd06a1bac3dee1f27ce49a1438e983eca843ffda10ce071d10e0f",
    detail: "Minted Settings NFT (pause_protocol = false)",
  },
  {
    step: "2. Fund B2B Payment Tranche",
    role: "Buyer Treasury",
    txHash: "70d159d8b28c733da81a0ae8772e2072d63a966e207f1fd415d4b4cb715d262f",
    detail: "Locked 10 tADA at hardened Aequitas Plutus V3 validator",
  },
  {
    step: "3. SubmitProof (SHA-256 Commitment)",
    role: "Supplier",
    txHash: "d106ea8b83fb32652d402140e55d490e56afbbd679bb6b3d0988a2545e332fd6",
    detail: "Plutus V3 spend + Settings ref input + 32-byte digest 0bdf30e9…",
  },
  {
    step: "4. Claim Settled Principal (Escape-Hatch Exit)",
    role: "Supplier",
    txHash: "238b240887770a1745551c3e63cc324323f07d98c980cf3c590720a2f0014543",
    detail: "Plutus V3 spend (non-custodial exit) -> 10 tADA released",
  },
] as const;

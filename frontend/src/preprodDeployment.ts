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
    "67a77ff8804b00fc65a61b10b9e277396f6fe00c6d56adb202af56d8",
  aequitasScriptAddress:
    "addr_test1wpn6wllcsp9splr95cd3pw0zwuuk7mlqp3k4dtdjq2h4dkqrjalse",
} as const;

export const VERIFIED_PREPROD_TXS = [
  {
    step: "0. Launch ContractsLibrary Settings",
    role: "Protocol Admin",
    txHash: "16e627894a0dd06a1bac3dee1f27ce49a1438e983eca843ffda10ce071d10e0f",
    detail: "Minted Settings NFT (pause_protocol = false) · 0.310 ADA",
  },
  {
    step: "1. Happy Path — Fund Tranche",
    role: "Buyer Treasury",
    txHash: "0f2479853f84713816cde5f60f914517bea46d6ccce3580369a4b029f42b0a54",
    detail: "Locked 10 tADA at hardened Aequitas Plutus V3 validator · 0.173 ADA",
  },
  {
    step: "2. Happy Path — SubmitProof (SHA-256)",
    role: "Supplier",
    txHash: "ced684bc676bc5f7e0edab66de8f031b12983ad2ab01b143439a2c87260a4fbc",
    detail: "Plutus V3 spend + Settings ref input + 32-byte commitment · 0.393 ADA",
  },
  {
    step: "3. Happy Path — Claim Principal",
    role: "Supplier",
    txHash: "a8aab8e4fb24a1c5eebce02ed4dfbf696582bf1d398c8c9719e62921e453d01b",
    detail: "Plutus V3 non-custodial exit → 10 tADA released · 0.374 ADA",
  },
  {
    step: "4. Dispute Path — Pause (1x Fair-Hold)",
    role: "Buyer",
    txHash: "52cc79a63d247c9f6335d5ac76e52b7e15d93c677379368b165be60fe28d2e01",
    detail: "Single bounded hold (pause_used = True, 30d hard cap) · 0.393 ADA",
  },
  {
    step: "5. Dispute Path — ResolveDispute",
    role: "Neutral Arbitrator",
    txHash: "fe0758a5b480df457862397ccbf5f8b2c54649cd50d93bf08061ce516ced79bd",
    detail: "Time-bounded arbitration strictly before pause_until · 0.375 ADA",
  },
  {
    step: "6. Non-Delivery — ReclaimExpired",
    role: "Buyer",
    txHash: "23efefb815796ad2278d331a60e44e19057dc4a1e7f8bb052fd0526dd7326a2c",
    detail: "Unilateral buyer refund after missed delivery deadline · 0.373 ADA",
  },
] as const;

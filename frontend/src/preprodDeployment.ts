import type { SettingsDeployment } from "aequitas-off-chain";

// Live deployment launched on Cardano Preprod (matches ../off-chain/settings.json).
export const PREPROD_SETTINGS_DEPLOYMENT: SettingsDeployment = {
  seedUtxo: {
    txHash: "dd750eb071ad30ed274bd5324e4b23903025216f455297a8966053d13b476b06",
    outputIndex: 0,
  },
  authKeyHash: "434cab9ca3bc596beecceac64215a9ae9c4ff978834cdb13ba18ca19",
  applyDelay: 0,
};

export const PREPROD_IDENTIFIERS = {
  settingsPolicyId: "5e34d80c45e2744833f32136c5588cf5f77b04e292eb61f1544d5a04",
  settingsTokenName: "73657474696e6773",
  settingsScriptAddress:
    "addr_test1wp0rfkqvgh38gjpn7vsnd32c3n6lw7cyu2fwkc0323x45pq9a3h2w",
  aequitasScriptHash:
    "567ce3e9d89a218d272e9700d4bdb35577ddb287a3fcec2d3fd48ba9",
  aequitasScriptAddress:
    "addr_test1wpt8eclfmzdzrrf896tsp49akd2h0hdjs73lempd8l2gh2gw9clpl",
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
    txHash: "39377c2df0e9c1079f45a4a3fd1bc448606c779cdd65ea4e7c3aeb34fb9f5cb2",
    detail: "Locked 10 tADA with Lace arbitrator & SLA windows",
  },
  {
    step: "3. SubmitProof (ALCOA+ SHA-256)",
    role: "Supplier",
    txHash: "b6ab0ce8f3d7fa9e5301285a3741708d54a1c84452dbde157f6675222cd18e99",
    detail: "Plutus V3 spend + Settings ref input + 32-byte digest c69a30b5…",
  },
  {
    step: "4. Claim Settled Principal",
    role: "Supplier",
    txHash: "2659f515a97c55c4a692cb9b19e7d0217f29f01270a6f3729cc358f35f16bb59",
    detail: "Plutus V3 spend + Settings ref input -> 10 tADA released",
  },
] as const;

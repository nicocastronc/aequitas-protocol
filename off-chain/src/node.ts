import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { config as loadDotenv } from "dotenv";
import {
  BlockfrostProvider,
  customNetwork,
  KoiosProvider,
  MeshWallet,
  type NetworkInput,
  YaciProvider,
} from "@meshsdk/core";

import { AequitasContract } from "./contract.js";
import {
  chainTime,
  ProtocolSettings,
  type SettingsDeployment,
} from "./settings.js";

// Node-only helpers: reading configuration from the environment, persisting the
// Settings deployment, and wiring up a provider (Yaci, Koios, Blockfrost, or
// Demeter) + wallet. Browser frontends import the package root ("."), which
// never pulls in `node:fs`.

const NETWORK_IDS = { preview: 0, preprod: 0, mainnet: 1 } as const;
export type Network = keyof typeof NETWORK_IDS;

const KOIOS_NETWORKS = {
  preview: "preview",
  preprod: "preprod",
  mainnet: "api",
} as const;

const demeterUrl = (network: Network, apiKey: string) =>
  `https://${apiKey}.cardano-${network}.blockfrost-m1.dmtr.host/api/v0`;

export type ChainProvider = BlockfrostProvider | KoiosProvider | YaciProvider;

export type ProviderConfig =
  | { kind: "yaci"; url: string; adminUrl?: string }
  | { kind: "koios"; network: Network; apiKey?: string }
  | { kind: "blockfrost"; projectIdOrUrl: string }
  | { kind: "demeter"; url: string };

export type AequitasEnv = {
  network: Network;
  networkId: 0 | 1;
  provider: ProviderConfig;
  mnemonic: string[];
};

export type EnvResult =
  | { ok: true; env: AequitasEnv }
  | { ok: false; missing: string[] };

/**
 * Load configuration from environment files (`../.env`, `.env.local`, `.env`).
 *
 * Connection priority:
 *   1. `INDEXER_URL` set -> local devnet (`YaciProvider`).
 *   2. `BLOCKFROST_API_KEY` set -> `BlockfrostProvider`.
 *   3. `KOIOS_API_KEY` set (or `CARDANO_PROVIDER=koios`) -> `KoiosProvider`.
 *   4. `DEMETER_API_KEY` set -> Demeter Blockfrost-compatible endpoint.
 */
export function loadEnv(
  envFiles = ["../.env.local", ".env.local", "../.env", ".env"],
): EnvResult {
  for (const path of envFiles) {
    if (existsSync(path)) loadDotenv({ path, override: false });
  }

  const network = (process.env.CARDANO_NETWORK ?? "preprod") as Network;
  const mnemonicRaw = process.env.MNEMONIC ?? "";
  const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
  const blockfrostKey = (process.env.BLOCKFROST_API_KEY ?? "").trim();
  const koiosKey = (process.env.KOIOS_API_KEY ?? "").trim();
  const demeterKey = (process.env.DEMETER_API_KEY ?? "").trim();
  const explicitProvider = (process.env.CARDANO_PROVIDER ?? "")
    .trim()
    .toLowerCase();

  const missing: string[] = [];
  if (!(network in NETWORK_IDS)) {
    missing.push("CARDANO_NETWORK (one of preview|preprod|mainnet)");
  }

  const validNetwork: Network = network in NETWORK_IDS ? network : "preprod";
  let provider: ProviderConfig | undefined;

  if (indexerUrl) {
    const adminUrl = (process.env.YACI_ADMIN_URL ?? "").trim();
    provider = {
      kind: "yaci",
      url: indexerUrl,
      adminUrl: adminUrl || undefined,
    };
  } else if (blockfrostKey) {
    provider = { kind: "blockfrost", projectIdOrUrl: blockfrostKey };
  } else if (koiosKey || explicitProvider === "koios") {
    provider = {
      kind: "koios",
      network: validNetwork,
      apiKey: koiosKey || undefined,
    };
  } else if (demeterKey) {
    provider = {
      kind: "demeter",
      url: demeterUrl(validNetwork, demeterKey),
    };
  } else {
    missing.push(
      "KOIOS_API_KEY, BLOCKFROST_API_KEY, or DEMETER_API_KEY (or start a local devnet: INDEXER_URL)",
    );
  }

  if (!mnemonicRaw.trim()) missing.push("MNEMONIC");
  if (missing.length > 0 || !provider) return { ok: false, missing };

  return {
    ok: true,
    env: {
      network: validNetwork,
      networkId: NETWORK_IDS[validNetwork],
      provider,
      mnemonic: mnemonicRaw.trim().split(/\s+/),
    },
  };
}

/** Construct the chain provider described by the resolved environment. */
export function createProvider(config: ProviderConfig): ChainProvider {
  switch (config.kind) {
    case "yaci":
      return config.adminUrl
        ? new YaciProvider(config.url, config.adminUrl)
        : new YaciProvider(config.url);
    case "koios": {
      const subnet = KOIOS_NETWORKS[config.network];
      return config.apiKey
        ? new KoiosProvider(subnet, config.apiKey)
        : new KoiosProvider(subnet);
    }
    case "blockfrost":
      return new BlockfrostProvider(config.projectIdOrUrl);
    case "demeter":
      return new BlockfrostProvider(config.url);
  }
}

/**
 * Resolve the Mesh `NetworkInput`. Public networks are named directly; local
 * devnets construct a `customNetwork` derived from the devnet's live block clock.
 */
export async function resolveNetwork(
  env: AequitasEnv,
  provider: ChainProvider,
): Promise<NetworkInput> {
  if (env.provider.kind !== "yaci") return env.network;

  let slotLengthMs = 1000;
  let epochLength = 432000;
  let magic: number | undefined;
  try {
    const genesis = await provider.get("genesis");
    if (Number(genesis?.slot_length) > 0) {
      slotLengthMs = Number(genesis.slot_length) * 1000;
    }
    if (Number(genesis?.epoch_length) > 0) {
      epochLength = Number(genesis.epoch_length);
    }
    if (Number.isSafeInteger(genesis?.network_magic)) {
      magic = genesis.network_magic;
    }
  } catch {
    // Yaci Store without /genesis: keep 1s default devnet slots.
  }
  const block = await provider.get("blocks/latest");
  const slot = Number(block?.slot);
  const time = Number(block?.time);
  if (!Number.isFinite(slot) || !Number.isFinite(time)) {
    throw new Error(
      "The devnet returned no latest block to derive its slot timing",
    );
  }
  return customNetwork({
    name: "devnet",
    magic,
    systemStart: time * 1000 - slot * slotLengthMs,
    slotLengthMs,
    epochLength,
  });
}

export const DEPLOYMENT_FILE = "settings.json";

export function loadDeployment(
  path = DEPLOYMENT_FILE,
): SettingsDeployment | null {
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, "utf-8")) as SettingsDeployment;
}

export function saveDeployment(
  deployment: SettingsDeployment,
  path = DEPLOYMENT_FILE,
): void {
  writeFileSync(path, `${JSON.stringify(deployment, null, 2)}\n`);
}

export async function createWalletFromEnv(env: AequitasEnv): Promise<{
  wallet: MeshWallet;
  provider: ChainProvider;
}> {
  const provider = createProvider(env.provider);
  const wallet = new MeshWallet({
    networkId: env.networkId,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words: env.mnemonic },
  });
  await wallet.init();
  return { wallet, provider };
}

export async function createAequitasContractFromEnv(options: {
  env: AequitasEnv;
  deployment: SettingsDeployment;
}): Promise<{
  contract: AequitasContract;
  settings: ProtocolSettings;
  wallet: MeshWallet;
  provider: ChainProvider;
}> {
  const { env, deployment } = options;
  const { wallet, provider } = await createWalletFromEnv(env);
  const network = await resolveNetwork(env, provider);

  const settings = new ProtocolSettings({
    provider,
    wallet,
    network,
    deployment,
  });
  const contract = new AequitasContract({
    provider,
    network,
    wallet,
    settings: settings.ref,
  });

  return { contract, settings, wallet, provider };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function waitForTx(
  provider: ChainProvider,
  txHash: string,
  address?: string,
  timeoutMs = 180_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if (
        (await provider.fetchUTxOs(txHash)).length > 0 &&
        (address === undefined ||
          (await provider.fetchAddressUTxOs(address)).some(
            (u) => u.input.txHash === txHash,
          ))
      ) {
        return;
      }
    } catch {
      // Not indexed yet
    }
    await wait(2500);
  }
  throw new Error(`tx ${txHash} was not confirmed in time`);
}

export async function waitUntil(
  provider: ChainProvider,
  time: number,
  timeoutMs = 600_000,
): Promise<void> {
  const ms = time - Date.now();
  if (ms > 0) await wait(ms);
  const deadline = Date.now() + timeoutMs;
  while ((await chainTime(provider)) < time) {
    if (Date.now() > deadline) {
      throw new Error("the chain did not advance in time");
    }
    await wait(2000);
  }
}

export async function topupOnDevnet(
  provider: ChainProvider,
  address: string,
  ada: string,
): Promise<boolean> {
  if (provider instanceof YaciProvider) {
    await provider.addressTopup(address, ada);
    return true;
  }
  return false;
}

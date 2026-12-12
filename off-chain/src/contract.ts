import {
  applyParamsToScript,
  type BuiltTx,
  type Data,
  deserializeAddress,
  deserializeDatum,
  type IFetcher,
  type ISubmitter,
  mConStr,
  mConStr0,
  mConStr1,
  mConStr2,
  mConStr3,
  networkConfig,
  type NetworkInput,
  output,
  pubKeyAddress,
  referenceInput,
  resolveScriptHash,
  scriptAddress,
  serializeAddressObj,
  spend,
  TxBuilder,
  type TxWallet,
  type UTxO,
  validity,
} from "@meshsdk/core";
import {
  authorizationParts,
  type Credential as ActorCredential,
  credentialToData,
  option,
  type ScriptAuthorizer,
  slotStart,
} from "@contracts-library/meshjs";

import { bundledBlueprint } from "./blueprint.generated.js";
import { chainTime } from "./settings.js";

// Browser- and Node-safe bindings for the Aequitas B2B Supplier Settlement
// validator (`aequitas.aequitas.spend`), composed with IOG's ContractsLibrary
// `Settings` reference input and pluggable `Credential` authorization.

export const LANGUAGE_VERSION = "V3" as const;

/** Maximum allowed tx validity range span on-chain (15 minutes in ms). */
export const MAX_TX_VALIDITY_MS = 900_000;

/** Compiled protocol-level hard ceiling on any single bounded dispute pause (30 days in ms). */
export const HARD_MAX_PAUSE_MS = 2_592_000_000;

/** Default tx validity TTL used for bounded actions (`SubmitProof`, `Pause`). */
export const DEFAULT_ACTION_TTL_MS = 180_000;

export type { ActorCredential, ScriptAuthorizer };

export type Blueprint = {
  validators: { title: string; compiledCode: string; [key: string]: unknown }[];
  [key: string]: unknown;
};

export type AequitasValidators = {
  /** Compiled UPLC hex of `aequitas.aequitas.spend`. */
  aequitas: string;
};

export type SettingsRef = {
  policyId: string;
  tokenName: string;
  address: string;
};

export type AequitasScriptInfo = {
  scriptCbor: string;
  scriptHash: string;
  scriptAddress: string;
};

export type AequitasDatum = {
  buyer: ActorCredential;
  supplier: ActorCredential;
  arbitrator: ActorCredential;
  amountLovelace: bigint;
  deliveryDeadline: number;
  reviewWindowMs: number;
  maxPauseDurationMs: number;
  /** 64-character lowercase hex SHA-256 / Blake2b-256 digest, or null. */
  proofHash: string | null;
  claimableAfter: number;
  pauseUsed: boolean;
  pauseUntil: number | null;
};

export type TrancheStatus =
  | "AWAITING_PROOF"
  | "EXPIRED_UNPROVEN"
  | "IN_REVIEW"
  | "PAUSED_DISPUTE"
  | "PAUSE_EXPIRED_CLAIMABLE"
  | "READY_TO_CLAIM";

export type AequitasTranche = {
  utxo: UTxO;
  datum: AequitasDatum;
};

export type FundTrancheInput = {
  buyer?: ActorCredential;
  supplier: ActorCredential;
  arbitrator: ActorCredential;
  amountLovelace: bigint;
  deliveryDeadline: number;
  reviewWindowMs: number;
  maxPauseDurationMs: number;
};

export type AequitasProvider = IFetcher & ISubmitter;
/** Backwards-compatible alias. */
export type GiftCardProvider = AequitasProvider;

export function findValidator(blueprint: Blueprint, suffix: string): string {
  const validator = blueprint.validators.find(
    (v) => v.title === suffix || v.title.endsWith(`.${suffix}`),
  );
  if (!validator) {
    const known = blueprint.validators.map((v) => v.title).join(", ");
    throw new Error(
      `Validator "${suffix}" not found in blueprint. Available: ${known}`,
    );
  }
  return validator.compiledCode;
}

export function getAequitasValidators(blueprint: Blueprint): AequitasValidators {
  return {
    aequitas: findValidator(blueprint, "aequitas.spend"),
  };
}

export { bundledBlueprint };

export function hasBundledBlueprint(): boolean {
  return bundledBlueprint !== null;
}

export function getBundledValidators(): AequitasValidators {
  if (bundledBlueprint === null) {
    throw new Error(
      "No blueprint was bundled into this build. Build the on-chain component " +
        "(its `just build` writes ../blueprint/plutus.json), then run the " +
        "off-chain `just build`.",
    );
  }
  return getAequitasValidators(bundledBlueprint);
}

/** Extract a key or script `ActorCredential` from any Cardano bech32 address. */
export function credentialFromAddress(bech32Address: string): ActorCredential {
  const { pubKeyHash, scriptHash } = deserializeAddress(bech32Address);
  if (scriptHash) return { kind: "script", hash: scriptHash.toLowerCase() };
  if (pubKeyHash) return { kind: "key", hash: pubKeyHash.toLowerCase() };
  throw new Error(`Unable to extract payment credential from ${bech32Address}`);
}

/** Derive an enterprise bech32 address controlled by `credential` on `networkId`. */
export function credentialToAddress(
  credential: ActorCredential,
  networkId: 0 | 1 = 0,
): string {
  const addrObj =
    credential.kind === "key"
      ? pubKeyAddress(credential.hash)
      : scriptAddress(credential.hash);
  return serializeAddressObj(addrObj, networkId);
}

/** Compute the human-readable lifecycle status of a tranche at `nowMs`. */
export function getTrancheStatus(
  datum: AequitasDatum,
  nowMs = Date.now(),
): TrancheStatus {
  if (datum.proofHash === null) {
    return nowMs > datum.deliveryDeadline
      ? "EXPIRED_UNPROVEN"
      : "AWAITING_PROOF";
  }
  if (datum.pauseUntil !== null) {
    const effectiveUnlock = Math.max(datum.pauseUntil, datum.claimableAfter);
    return nowMs >= effectiveUnlock
      ? "PAUSE_EXPIRED_CLAIMABLE"
      : "PAUSED_DISPUTE";
  }
  return nowMs >= datum.claimableAfter ? "READY_TO_CLAIM" : "IN_REVIEW";
}

/** Normalize and validate a 32-byte (64 hex chars) delivery proof digest. */
export function normalizeProofHash(hex: string): string {
  const cleaned = hex.trim().replace(/^0x/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(cleaned)) {
    throw new Error(
      "Invalid proofHash: expected a 32-byte (64 hex character) SHA-256 digest.",
    );
  }
  return cleaned;
}

/** Encode `AequitasDatum` to Mesh Plutus `Data` (`Constr 0 [11 fields]`). */
export function encodeAequitasDatum(datum: AequitasDatum): Data {
  if (datum.amountLovelace <= 0n) {
    throw new Error("amountLovelace must be positive");
  }
  if (datum.reviewWindowMs <= 0 || datum.maxPauseDurationMs <= 0) {
    throw new Error("reviewWindowMs and maxPauseDurationMs must be positive");
  }
  const normalizedHash =
    datum.proofHash !== null ? normalizeProofHash(datum.proofHash) : null;

  return mConStr0([
    credentialToData(datum.buyer),
    credentialToData(datum.supplier),
    credentialToData(datum.arbitrator),
    datum.amountLovelace,
    datum.deliveryDeadline,
    datum.reviewWindowMs,
    datum.maxPauseDurationMs,
    option(normalizedHash, (h) => h),
    datum.claimableAfter,
    datum.pauseUsed ? mConStr1([]) : mConStr0([]),
    option(datum.pauseUntil, (t) => t),
  ]);
}

type PlutusJson = {
  constructor?: number | bigint;
  fields?: PlutusJson[];
  int?: number | bigint;
  bytes?: string;
};

function constrIdx(v: PlutusJson | undefined): number | null {
  const idx = v?.constructor;
  return typeof idx === "number" || typeof idx === "bigint" ? Number(idx) : null;
}

function decodeCredential(v: PlutusJson | undefined): ActorCredential {
  const idx = constrIdx(v);
  const hash = v?.fields?.[0]?.bytes;
  if ((idx !== 0 && idx !== 1) || typeof hash !== "string" || hash.length !== 56) {
    throw new Error("Invalid Credential in AequitasDatum");
  }
  return { kind: idx === 0 ? "key" : "script", hash: hash.toLowerCase() };
}

function decodeInt(v: PlutusJson | undefined, name: string): bigint {
  if (v?.int === undefined) {
    throw new Error(`Expected integer field "${name}" in AequitasDatum`);
  }
  return BigInt(v.int);
}

function decodeBool(v: PlutusJson | undefined, name: string): boolean {
  const idx = constrIdx(v);
  if (idx !== 0 && idx !== 1) {
    throw new Error(`Expected boolean field "${name}" in AequitasDatum`);
  }
  return idx === 1;
}

/** Decode a CBOR inline datum into `AequitasDatum`. */
export function decodeAequitasDatum(datumCbor: string): AequitasDatum {
  const json = deserializeDatum<PlutusJson>(datumCbor);
  if (constrIdx(json) !== 0 || !Array.isArray(json.fields) || json.fields.length !== 11) {
    throw new Error("Datum CBOR is not an AequitasDatum Constr(0, [11])");
  }
  const f = json.fields;

  const proofIdx = constrIdx(f[7]);
  let proofHash: string | null = null;
  if (proofIdx === 0) {
    const b = f[7]?.fields?.[0]?.bytes;
    if (typeof b !== "string") throw new Error("Invalid Some(proof_hash)");
    proofHash = b.toLowerCase();
  } else if (proofIdx !== 1) {
    throw new Error("Invalid Option<ByteArray> for proof_hash");
  }

  const pauseUntilIdx = constrIdx(f[10]);
  let pauseUntil: number | null = null;
  if (pauseUntilIdx === 0) {
    pauseUntil = Number(decodeInt(f[10]?.fields?.[0], "pause_until"));
  } else if (pauseUntilIdx !== 1) {
    throw new Error("Invalid Option<Int> for pause_until");
  }

  return {
    buyer: decodeCredential(f[0]),
    supplier: decodeCredential(f[1]),
    arbitrator: decodeCredential(f[2]),
    amountLovelace: decodeInt(f[3], "amount_lovelace"),
    deliveryDeadline: Number(decodeInt(f[4], "delivery_deadline")),
    reviewWindowMs: Number(decodeInt(f[5], "review_window_ms")),
    maxPauseDurationMs: Number(decodeInt(f[6], "max_pause_duration_ms")),
    proofHash,
    claimableAfter: Number(decodeInt(f[8], "claimable_after")),
    pauseUsed: decodeBool(f[9], "pause_used"),
    pauseUntil,
  };
}

/** Redeemer encoders mirroring `AequitasRedeemer` in `on-chain/lib/aequitas/types.ak`. */
export const aequitasRedeemers = {
  submitProof: (proofHashHex: string): Data =>
    mConStr0([normalizeProofHash(proofHashHex)]),
  reclaimExpired: (): Data => mConStr1([]),
  pause: (): Data => mConStr2([]),
  resolveDispute: (releaseToSupplier: boolean): Data =>
    mConStr3([releaseToSupplier ? mConStr1([]) : mConStr0([])]),
  claim: (): Data => mConStr(4, []),
};

/** Locate the Settings UTxO carrying the settings NFT. */
export async function findSettingsUtxo(
  fetcher: IFetcher,
  settings: SettingsRef,
): Promise<UTxO | undefined> {
  const utxos = await fetcher.fetchAddressUTxOs(
    settings.address,
    settings.policyId + settings.tokenName,
  );
  return utxos.find((u) => u.output.plutusData !== undefined);
}

export type AequitasContractInput = {
  provider: AequitasProvider;
  network: NetworkInput;
  wallet: TxWallet;
  settings: SettingsRef;
};

export class AequitasContract {
  private readonly provider: AequitasProvider;
  private readonly network: NetworkInput;
  private readonly networkId: 0 | 1;
  private readonly wallet: TxWallet;
  private readonly settings: SettingsRef;
  private readonly builder: TxBuilder;
  private readonly aequitasCompiledCode: string;

  constructor(input: AequitasContractInput) {
    this.provider = input.provider;
    this.network = input.network;
    this.networkId = networkConfig(input.network).networkId === 1 ? 1 : 0;
    this.wallet = input.wallet;
    this.settings = input.settings;
    this.builder = new TxBuilder({
      network: input.network,
      provider: input.provider,
    });
    this.aequitasCompiledCode = getBundledValidators().aequitas;
  }

  /** Apply `(settings_policy, settings_token_name)` to `aequitas.spend`. */
  getScript(): AequitasScriptInfo {
    const scriptCbor = applyParamsToScript(this.aequitasCompiledCode, [
      this.settings.policyId,
      this.settings.tokenName,
    ]);
    const scriptHash = resolveScriptHash(scriptCbor, LANGUAGE_VERSION);
    const address = this.builder.scriptAddress({
      code: scriptCbor,
      version: LANGUAGE_VERSION,
    });
    return { scriptCbor, scriptHash, scriptAddress: address };
  }

  private async requireSettingsUtxo(): Promise<UTxO> {
    const settingsUtxo = await findSettingsUtxo(this.provider, this.settings);
    if (settingsUtxo === undefined) {
      throw new Error(
        `Settings UTxO not found at ${this.settings.address}. ` +
          "Launch the Settings instance first (`just -f off-chain/Justfile settings-init`).",
      );
    }
    return settingsUtxo;
  }

  private alignBoundedWindow(
    rawNow: number,
    ttlMs: number,
    maxUpperBound?: number,
  ): { fromMs: number; untilMs: number } {
    const effectiveTtl = Math.min(ttlMs, MAX_TX_VALIDITY_MS);
    const fromMs = slotStart(this.builder, rawNow);
    const rawUntil =
      maxUpperBound !== undefined
        ? Math.min(fromMs + effectiveTtl, maxUpperBound)
        : fromMs + effectiveTtl;
    const untilMs = slotStart(this.builder, rawUntil);
    if (untilMs < fromMs) {
      throw new Error(
        `Action deadline (${maxUpperBound}) has already passed at chain time ${fromMs}.`,
      );
    }
    return { fromMs, untilMs };
  }

  /** Fetch and decode all live Aequitas payment tranches at the script address. */
  listTranches = async (): Promise<AequitasTranche[]> => {
    const { scriptAddress: addr } = this.getScript();
    const utxos = await this.provider.fetchAddressUTxOs(addr);
    const tranches: AequitasTranche[] = [];
    for (const utxo of utxos) {
      if (!utxo.output.plutusData) continue;
      try {
        const datum = decodeAequitasDatum(utxo.output.plutusData);
        tranches.push({ utxo, datum });
      } catch {
        // Ignore unrelated UTxOs with non-Aequitas datums.
      }
    }
    return tranches;
  };

  /** Locate and decode the Aequitas tranche UTxO created or updated in `txHash`. */
  getTrancheUtxo = async (
    txHash: string,
  ): Promise<AequitasTranche | undefined> => {
    const { scriptAddress: addr } = this.getScript();
    const utxos = await this.provider.fetchUTxOs(txHash);
    for (const utxo of utxos) {
      if (utxo.output.address !== addr || !utxo.output.plutusData) continue;
      return { utxo, datum: decodeAequitasDatum(utxo.output.plutusData) };
    }
    return undefined;
  };

  /**
   * 1. Fund a new B2B supplier payment tranche at the Aequitas script address.
   *    If `input.buyer` is omitted, derives it from the payer wallet's address.
   */
  fundTranche = async (
    input: FundTrancheInput,
  ): Promise<{ built: BuiltTx; datum: AequitasDatum; scriptAddress: string }> => {
    const { changeAddress } = await this.builder.readPayer(this.wallet);
    const buyer = input.buyer ?? credentialFromAddress(changeAddress);
    const { scriptAddress: addr } = this.getScript();

    const datum: AequitasDatum = {
      buyer,
      supplier: input.supplier,
      arbitrator: input.arbitrator,
      amountLovelace: input.amountLovelace,
      deliveryDeadline: input.deliveryDeadline,
      reviewWindowMs: input.reviewWindowMs,
      maxPauseDurationMs: input.maxPauseDurationMs,
      proofHash: null,
      claimableAfter: 0,
      pauseUsed: false,
      pauseUntil: null,
    };

    const built = await this.builder.build(
      [
        output({
          address: addr,
          value: { lovelace: datum.amountLovelace },
          datum: { type: "inline", data: encodeAequitasDatum(datum) },
          label: "aequitasTranche",
        }),
      ],
      { payer: this.wallet },
    );

    return { built, datum, scriptAddress: addr };
  };

  /**
   * 2. `SubmitProof`: Supplier anchors a 32-byte SHA-256 delivery digest before
   *    `deliveryDeadline`, opening the buyer's inspection window.
   */
  submitProof = async (
    trancheUtxo: UTxO,
    proofHashHex: string,
    options?: {
      now?: number;
      ttlMs?: number;
      authorizer?: ScriptAuthorizer;
    },
  ): Promise<{ built: BuiltTx; nextDatum: AequitasDatum }> => {
    const settingsUtxo = await this.requireSettingsUtxo();
    const datum = decodeAequitasDatum(trancheUtxo.output.plutusData!);
    const normalizedHash = normalizeProofHash(proofHashHex);
    const now = options?.now ?? (await chainTime(this.provider));
    const { fromMs, untilMs } = this.alignBoundedWindow(
      now,
      options?.ttlMs ?? DEFAULT_ACTION_TTL_MS,
      datum.deliveryDeadline,
    );

    const nextDatum: AequitasDatum = {
      ...datum,
      proofHash: normalizedHash,
      claimableAfter: untilMs + datum.reviewWindowMs,
      pauseUsed: false,
      pauseUntil: null,
    };

    const { scriptCbor } = this.getScript();
    const inputLovelace = BigInt(
      trancheUtxo.output.amount.find((a) => a.unit === "lovelace")?.quantity ??
        datum.amountLovelace.toString(),
    );
    const lockedLovelace =
      inputLovelace > datum.amountLovelace ? inputLovelace : datum.amountLovelace;

    const built = await this.builder.build(
      [
        spend.plutus({
          utxo: trancheUtxo,
          script: { code: scriptCbor, version: LANGUAGE_VERSION },
          redeemer: { data: aequitasRedeemers.submitProof(normalizedHash) },
          label: "aequitasTranche",
        }),
        output({
          address: trancheUtxo.output.address,
          value: { lovelace: lockedLovelace },
          datum: { type: "inline", data: encodeAequitasDatum(nextDatum) },
          label: "aequitasContinuation",
        }),
        referenceInput({ utxo: settingsUtxo, label: "settings" }),
        authorizationParts(datum.supplier, options?.authorizer),
        validity({ from: fromMs, until: untilMs }),
      ],
      { payer: this.wallet },
    );

    return { built, nextDatum };
  };

  /**
   * 3. `Pause`: Buyer triggers the single, non-chainable Fair-Hold dispute freeze
   *    within the review window (`pauseUsed = true`, `pauseUntil = until + maxPauseDurationMs`).
   */
  pauseTranche = async (
    trancheUtxo: UTxO,
    options?: {
      now?: number;
      ttlMs?: number;
      authorizer?: ScriptAuthorizer;
    },
  ): Promise<{ built: BuiltTx; nextDatum: AequitasDatum }> => {
    const settingsUtxo = await this.requireSettingsUtxo();
    const datum = decodeAequitasDatum(trancheUtxo.output.plutusData!);
    if (datum.proofHash === null) {
      throw new Error("Cannot pause a tranche before delivery proof is submitted.");
    }
    if (datum.pauseUsed) {
      throw new Error(
        "Anti-griefing rule: this tranche has already used its one-time pause.",
      );
    }

    const now = options?.now ?? (await chainTime(this.provider));
    const { fromMs, untilMs } = this.alignBoundedWindow(
      now,
      options?.ttlMs ?? DEFAULT_ACTION_TTL_MS,
      datum.claimableAfter,
    );

    const effectivePauseMs = Math.min(
      datum.maxPauseDurationMs,
      HARD_MAX_PAUSE_MS,
    );
    const nextDatum: AequitasDatum = {
      ...datum,
      pauseUsed: true,
      pauseUntil: untilMs + effectivePauseMs,
    };

    const { scriptCbor } = this.getScript();
    const inputLovelace = BigInt(
      trancheUtxo.output.amount.find((a) => a.unit === "lovelace")?.quantity ??
        datum.amountLovelace.toString(),
    );
    const lockedLovelace =
      inputLovelace > datum.amountLovelace ? inputLovelace : datum.amountLovelace;

    const built = await this.builder.build(
      [
        spend.plutus({
          utxo: trancheUtxo,
          script: { code: scriptCbor, version: LANGUAGE_VERSION },
          redeemer: { data: aequitasRedeemers.pause() },
          label: "aequitasTranche",
        }),
        output({
          address: trancheUtxo.output.address,
          value: { lovelace: lockedLovelace },
          datum: { type: "inline", data: encodeAequitasDatum(nextDatum) },
          label: "aequitasContinuation",
        }),
        referenceInput({ utxo: settingsUtxo, label: "settings" }),
        authorizationParts(datum.buyer, options?.authorizer),
        validity({ from: fromMs, until: untilMs }),
      ],
      { payer: this.wallet },
    );

    return { built, nextDatum };
  };

  private payoutLovelaceFor(trancheUtxo: UTxO, datum: AequitasDatum): bigint {
    const inputLovelace = BigInt(
      trancheUtxo.output.amount.find((a) => a.unit === "lovelace")?.quantity ??
        datum.amountLovelace.toString(),
    );
    return inputLovelace > datum.amountLovelace
      ? inputLovelace
      : datum.amountLovelace;
  }

  /**
   * 4. `ResolveDispute`: Neutral arbitrator settles an active dispute strictly
   *    before `pauseUntil` expires, routing the full UTxO principal to Supplier or Buyer.
   *    Escape-hatch exit: does not depend on global Settings pause state.
   */
  resolveDispute = async (
    trancheUtxo: UTxO,
    releaseToSupplier: boolean,
    options?: {
      recipientAddress?: string;
      now?: number;
      ttlMs?: number;
      authorizer?: ScriptAuthorizer;
    },
  ): Promise<BuiltTx> => {
    const datum = decodeAequitasDatum(trancheUtxo.output.plutusData!);
    if (datum.pauseUntil === null) {
      throw new Error("Tranche is not currently in a paused dispute state.");
    }

    const now = options?.now ?? (await chainTime(this.provider));
    // Must remain strictly below pauseUntil (`tx_upper < pause_expiry`).
    const maxSlotBeforeExpiry = datum.pauseUntil - 1000;
    const { fromMs, untilMs } = this.alignBoundedWindow(
      now,
      options?.ttlMs ?? DEFAULT_ACTION_TTL_MS,
      maxSlotBeforeExpiry,
    );

    const recipientCred = releaseToSupplier ? datum.supplier : datum.buyer;
    const payoutAddress =
      options?.recipientAddress ??
      credentialToAddress(recipientCred, this.networkId);
    const { scriptCbor } = this.getScript();
    const payoutLovelace = this.payoutLovelaceFor(trancheUtxo, datum);

    return this.builder.build(
      [
        spend.plutus({
          utxo: trancheUtxo,
          script: { code: scriptCbor, version: LANGUAGE_VERSION },
          redeemer: {
            data: aequitasRedeemers.resolveDispute(releaseToSupplier),
          },
          label: "aequitasTranche",
        }),
        output({
          address: payoutAddress,
          value: { lovelace: payoutLovelace },
          label: "aequitasDisputePayout",
        }),
        authorizationParts(datum.arbitrator, options?.authorizer),
        validity({ from: fromMs, until: untilMs }),
      ],
      { payer: this.wallet },
    );
  };

  /**
   * 5. `Claim`: Supplier claims the full UTxO principal once `claimableAfter` is reached
   *    (unpaused) OR `max(pauseUntil, claimableAfter)` has expired without arbitrator reversal.
   *    Escape-hatch exit: always permitted even if global Settings is paused.
   */
  claimTranche = async (
    trancheUtxo: UTxO,
    options?: {
      recipientAddress?: string;
      now?: number;
      authorizer?: ScriptAuthorizer;
    },
  ): Promise<BuiltTx> => {
    const datum = decodeAequitasDatum(trancheUtxo.output.plutusData!);
    if (datum.proofHash === null) {
      throw new Error("Cannot claim a tranche without a submitted delivery proof.");
    }

    const now = options?.now ?? (await chainTime(this.provider));
    const unlockAt =
      datum.pauseUntil !== null
        ? Math.max(datum.pauseUntil, datum.claimableAfter)
        : datum.claimableAfter;
    const fromMs = slotStart(this.builder, Math.max(now, unlockAt));

    const payoutAddress =
      options?.recipientAddress ??
      credentialToAddress(datum.supplier, this.networkId);
    const { scriptCbor } = this.getScript();
    const payoutLovelace = this.payoutLovelaceFor(trancheUtxo, datum);

    return this.builder.build(
      [
        spend.plutus({
          utxo: trancheUtxo,
          script: { code: scriptCbor, version: LANGUAGE_VERSION },
          redeemer: { data: aequitasRedeemers.claim() },
          label: "aequitasTranche",
        }),
        output({
          address: payoutAddress,
          value: { lovelace: payoutLovelace },
          label: "aequitasSupplierPayout",
        }),
        authorizationParts(datum.supplier, options?.authorizer),
        validity({ from: fromMs }),
      ],
      { payer: this.wallet },
    );
  };

  /**
   * 6. `ReclaimExpired`: Buyer recovers 100% of UTxO principal if `deliveryDeadline`
   *    passed with `proofHash === null`.
   *    Escape-hatch exit: always permitted even if global Settings is paused.
   */
  reclaimExpired = async (
    trancheUtxo: UTxO,
    options?: {
      recipientAddress?: string;
      now?: number;
      authorizer?: ScriptAuthorizer;
    },
  ): Promise<BuiltTx> => {
    const datum = decodeAequitasDatum(trancheUtxo.output.plutusData!);
    if (datum.proofHash !== null) {
      throw new Error("Cannot reclaim: supplier has already anchored delivery proof.");
    }

    const now = options?.now ?? (await chainTime(this.provider));
    // Validator requires `tx_lower > delivery_deadline`; bump to next slot past deadline if needed.
    const minValidFrom = datum.deliveryDeadline + 1000;
    const fromMs = slotStart(this.builder, Math.max(now, minValidFrom));

    const payoutAddress =
      options?.recipientAddress ??
      credentialToAddress(datum.buyer, this.networkId);
    const { scriptCbor } = this.getScript();
    const payoutLovelace = this.payoutLovelaceFor(trancheUtxo, datum);

    return this.builder.build(
      [
        spend.plutus({
          utxo: trancheUtxo,
          script: { code: scriptCbor, version: LANGUAGE_VERSION },
          redeemer: { data: aequitasRedeemers.reclaimExpired() },
          label: "aequitasTranche",
        }),
        output({
          address: payoutAddress,
          value: { lovelace: payoutLovelace },
          label: "aequitasBuyerReclaim",
        }),
        authorizationParts(datum.buyer, options?.authorizer),
        validity({ from: fromMs }),
      ],
      { payer: this.wallet },
    );
  };
}

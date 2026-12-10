import { serializeData } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import {
  AequitasContract,
  type AequitasDatum,
  credentialFromAddress,
  credentialToAddress,
  decodeAequitasDatum,
  encodeAequitasDatum,
  getBundledValidators,
  getTrancheStatus,
  hasBundledBlueprint,
  normalizeProofHash,
  type SettingsRef,
} from "./contract.js";
import { settingsRefFor } from "./settings.js";

const bundled = hasBundledBlueprint();

const SEED_UTXO = {
  txHash: "0000000000000000000000000000000000000000000000000000000000000000",
  outputIndex: 0,
};

const BUYER_HASH = "22222222222222222222222222222222222222222222222222222222";
const SUPPLIER_HASH = "33333333333333333333333333333333333333333333333333333333";
const ARBITRATOR_SCRIPT =
  "44444444444444444444444444444444444444444444444444444444";
const SAMPLE_PROOF =
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

function settingsRef(outputIndex: number): SettingsRef {
  return settingsRefFor(
    {
      seedUtxo: { ...SEED_UTXO, outputIndex },
      authKeyHash: "00000000000000000000000000000000000000000000000000000000",
      applyDelay: 0,
    },
    0,
  );
}

function offlineContract(settings: SettingsRef): AequitasContract {
  return new AequitasContract({
    provider: undefined as never,
    wallet: undefined as never,
    network: "preprod",
    settings,
  });
}

describe("AequitasContract off-chain", () => {
  it.runIf(bundled)("bundles the aequitas.spend validator from blueprint", () => {
    const { aequitas } = getBundledValidators();
    expect(aequitas.length).toBeGreaterThan(0);
  });

  it.runIf(bundled)(
    "derives deterministic script hash and preprod address bound to Settings",
    () => {
      const a = offlineContract(settingsRef(0)).getScript();
      const b = offlineContract(settingsRef(1)).getScript();

      expect(a.scriptHash).toMatch(/^[0-9a-f]{56}$/);
      expect(a.scriptAddress.startsWith("addr_test")).toBe(true);
      expect(b.scriptHash).not.toBe(a.scriptHash);
      expect(b.scriptAddress).not.toBe(a.scriptAddress);
    },
  );

  it("round-trips key and script credentials through bech32 addresses", () => {
    const keyCred = { kind: "key", hash: BUYER_HASH } as const;
    const scriptCred = { kind: "script", hash: ARBITRATOR_SCRIPT } as const;

    expect(credentialFromAddress(credentialToAddress(keyCred, 0))).toEqual(
      keyCred,
    );
    expect(credentialFromAddress(credentialToAddress(scriptCred, 0))).toEqual(
      scriptCred,
    );
  });

  it("round-trips funded, proven, and paused AequitasDatum values via CBOR", () => {
    const funded: AequitasDatum = {
      buyer: { kind: "key", hash: BUYER_HASH },
      supplier: { kind: "key", hash: SUPPLIER_HASH },
      arbitrator: { kind: "script", hash: ARBITRATOR_SCRIPT },
      amountLovelace: 50_000_000n,
      deliveryDeadline: 1_800_000_000_000,
      reviewWindowMs: 172_800_000,
      maxPauseDurationMs: 604_800_000,
      proofHash: null,
      claimableAfter: 0,
      pauseUsed: false,
      pauseUntil: null,
    };

    const fundedCbor = serializeData(encodeAequitasDatum(funded), "Mesh");
    expect(decodeAequitasDatum(fundedCbor)).toEqual(funded);

    const paused: AequitasDatum = {
      ...funded,
      proofHash: SAMPLE_PROOF,
      claimableAfter: 1_800_100_000_000,
      pauseUsed: true,
      pauseUntil: 1_800_700_000_000,
    };
    const pausedCbor = serializeData(encodeAequitasDatum(paused), "Mesh");
    expect(decodeAequitasDatum(pausedCbor)).toEqual(paused);
  });

  it("computes accurate tranche lifecycle statuses across deadlines and freezes", () => {
    const base: AequitasDatum = {
      buyer: { kind: "key", hash: BUYER_HASH },
      supplier: { kind: "key", hash: SUPPLIER_HASH },
      arbitrator: { kind: "key", hash: ARBITRATOR_SCRIPT },
      amountLovelace: 10_000_000n,
      deliveryDeadline: 1_000,
      reviewWindowMs: 500,
      maxPauseDurationMs: 2_000,
      proofHash: null,
      claimableAfter: 0,
      pauseUsed: false,
      pauseUntil: null,
    };

    expect(getTrancheStatus(base, 900)).toBe("AWAITING_PROOF");
    expect(getTrancheStatus(base, 1_001)).toBe("EXPIRED_UNPROVEN");

    const proven = { ...base, proofHash: SAMPLE_PROOF, claimableAfter: 1_500 };
    expect(getTrancheStatus(proven, 1_200)).toBe("IN_REVIEW");
    expect(getTrancheStatus(proven, 1_500)).toBe("READY_TO_CLAIM");

    const paused = { ...proven, pauseUsed: true, pauseUntil: 3_500 };
    expect(getTrancheStatus(paused, 2_000)).toBe("PAUSED_DISPUTE");
    expect(getTrancheStatus(paused, 3_500)).toBe("PAUSE_EXPIRED_CLAIMABLE");
  });

  it("rejects malformed non-32-byte delivery proof digests", () => {
    expect(() => normalizeProofHash("deadbeef")).toThrow(/32-byte/);
    expect(normalizeProofHash(`0x${SAMPLE_PROOF.toUpperCase()}`)).toBe(
      SAMPLE_PROOF,
    );
  });
});

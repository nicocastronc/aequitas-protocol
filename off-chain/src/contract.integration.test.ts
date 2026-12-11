import { createHash } from "node:crypto";
import { existsSync } from "node:fs";

import { config as loadDotenv } from "dotenv";
import { type BuiltTx, MeshWallet, YaciProvider } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import {
  AequitasContract,
  credentialFromAddress,
  hasBundledBlueprint,
} from "./contract.js";
import { resolveNetwork, waitForTx, waitUntil } from "./node.js";
import { chainTime, launchSettings, ProtocolSettings } from "./settings.js";

for (const path of ["../.env", ".env.local", ".env"]) {
  if (existsSync(path)) loadDotenv({ path, override: false });
}

const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
const adminUrl = (
  process.env.YACI_ADMIN_URL ?? "http://localhost:10000"
).trim();
const canRun = indexerUrl !== "" && hasBundledBlueprint();
const requireDevnet =
  (process.env.CARDANO_INIT_REQUIRE_DEVNET ?? "").trim() !== "";

if (requireDevnet && indexerUrl !== "" && !hasBundledBlueprint()) {
  describe("Aequitas + Settings on a Yaci devnet", () => {
    it("must run under CARDANO_INIT_REQUIRE_DEVNET (devnet is live)", () => {
      throw new Error(
        "Devnet is live but no bundled blueprint — build the on-chain component first.",
      );
    });
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function signAndSubmit(built: BuiltTx): Promise<string> {
  await built.sign();
  await built.submit();
  return built.txHash;
}

async function poll<T>(
  fn: () => Promise<T>,
  ok: (v: T) => boolean,
  tries = 60,
  ms = 1000,
): Promise<T> {
  let last!: T;
  for (let i = 0; i < tries; i++) {
    last = await fn();
    if (ok(last)) return last;
    await wait(ms);
  }
  throw new Error("timed out waiting for the devnet to reach the expected state");
}

async function makeFundedWallet(provider: YaciProvider): Promise<{
  wallet: MeshWallet;
  address: string;
  words: string[];
}> {
  const brewed = MeshWallet.brew();
  const words = Array.isArray(brewed) ? brewed : String(brewed).split(" ");
  const wallet = new MeshWallet({
    networkId: 0,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words },
  });
  await wallet.init();
  const address = await wallet.getChangeAddress();
  await provider.addressTopup(address, "15");
  await provider.addressTopup(address, "1000");
  await provider.addressTopup(address, "1000");
  await poll(
    () => provider.fetchAddressUTxOs(address),
    (utxos) => utxos.length >= 3,
  );
  return { wallet, address, words };
}

(canRun ? describe : describe.skip)(
  "Aequitas + ContractsLibrary Settings on a Yaci devnet",
  () => {
    it(
      "executes Happy Path, Settings emergency pause, Fair-Hold freeze, anti-double-pause, and Arbitrator resolution",
      async () => {
        const provider = new YaciProvider(indexerUrl, adminUrl);

        const buyer = await makeFundedWallet(provider);
        const supplier = await makeFundedWallet(provider);
        const arbitrator = await makeFundedWallet(provider);

        const network = await resolveNetwork(
          {
            network: "preprod",
            networkId: 0,
            provider: { kind: "yaci", url: indexerUrl, adminUrl },
            mnemonic: buyer.words,
          },
          provider,
        );

        // 1. Launch ContractsLibrary Settings instance (unpaused).
        const settingsInput = { provider, wallet: buyer.wallet, network };
        const launch = await launchSettings({ ...settingsInput, applyDelay: 0 });
        await waitForTx(provider, await signAndSubmit(launch.built));
        const settings = new ProtocolSettings({
          ...settingsInput,
          deployment: launch.deployment,
        });
        expect(await settings.read()).toEqual({ paused: false, pending: null });

        const buyerContract = new AequitasContract({
          provider,
          network,
          wallet: buyer.wallet,
          settings: settings.ref,
        });
        const supplierContract = new AequitasContract({
          provider,
          network,
          wallet: supplier.wallet,
          settings: settings.ref,
        });
        const arbContract = new AequitasContract({
          provider,
          network,
          wallet: arbitrator.wallet,
          settings: settings.ref,
        });

        const setGlobalPaused = async (paused: boolean) => {
          const proposal = await settings.proposePaused(paused);
          await waitForTx(provider, await signAndSubmit(proposal.built));
          await waitUntil(provider, proposal.applyAfter);
          await waitForTx(provider, await signAndSubmit(await settings.apply()));
          expect(await settings.read()).toEqual({ paused, pending: null });
        };

        const proofDigest = createHash("sha256")
          .update("PO-2026-001 Signed Delivery Receipt PDF", "utf-8")
          .digest("hex");

        // 2. Scenario A: Fund -> Global Settings Pause blocks SubmitProof -> Unpause -> SubmitProof -> Claim (escape hatch)
        // Note: Each `setGlobalPaused` round waits `PROPOSE_TTL_MS` (180s), so give `deliveryDeadline`
        // generous headroom (30 minutes) across two Settings updates.
        const nowA = await chainTime(provider);
        const fundedA = await buyerContract.fundTranche({
          buyer: credentialFromAddress(buyer.address),
          supplier: credentialFromAddress(supplier.address),
          arbitrator: credentialFromAddress(arbitrator.address),
          amountLovelace: 25_000_000n,
          deliveryDeadline: nowA + 1_800_000,
          reviewWindowMs: 4_000,
          maxPauseDurationMs: 60_000,
        });
        const fundTxA = await signAndSubmit(fundedA.built);
        await waitForTx(provider, fundTxA, fundedA.scriptAddress);

        const trancheA0 = await supplierContract.getTrancheUtxo(fundTxA);
        expect(trancheA0).toBeDefined();

        // Global Settings pause blocks state-advancing transitions (`SubmitProof`)
        await setGlobalPaused(true);
        await expect(
          supplierContract.submitProof(trancheA0!.utxo, proofDigest, {
            ttlMs: 10_000,
          }),
        ).rejects.toThrow();

        // Unpause Settings -> Supplier anchors proof cleanly
        await setGlobalPaused(false);
        const proofA = await supplierContract.submitProof(
          trancheA0!.utxo,
          proofDigest,
          { ttlMs: 10_000 },
        );
        const proofTxA = await signAndSubmit(proofA.built);
        await waitForTx(provider, proofTxA, fundedA.scriptAddress);

        const trancheA1 = await supplierContract.getTrancheUtxo(proofTxA);
        expect(trancheA1?.datum.proofHash).toBe(proofDigest);

        await waitUntil(provider, trancheA1!.datum.claimableAfter + 1_000);

        // Non-custodial escape hatch: Claim still succeeds even while Settings is paused!
        await setGlobalPaused(true);
        const claimA = await supplierContract.claimTranche(trancheA1!.utxo, {
          recipientAddress: supplier.address,
        });
        const claimTxA = await signAndSubmit(claimA);
        await waitForTx(provider, claimTxA);
        expect(claimTxA).toMatch(/^[0-9a-f]{64}$/);
        await setGlobalPaused(false);

        // 3. Scenario B: Fund -> SubmitProof -> Fair-Hold Pause -> Double Pause Rejected -> Arbitrator Refunds Buyer
        const nowB = await chainTime(provider);
        const fundedB = await buyerContract.fundTranche({
          buyer: credentialFromAddress(buyer.address),
          supplier: credentialFromAddress(supplier.address),
          arbitrator: credentialFromAddress(arbitrator.address),
          amountLovelace: 30_000_000n,
          deliveryDeadline: nowB + 1_800_000,
          reviewWindowMs: 300_000,
          maxPauseDurationMs: 300_000,
        });
        const fundTxB = await signAndSubmit(fundedB.built);
        await waitForTx(provider, fundTxB, fundedB.scriptAddress);

        const trancheB0 = await supplierContract.getTrancheUtxo(fundTxB);
        const proofB = await supplierContract.submitProof(
          trancheB0!.utxo,
          proofDigest,
          { ttlMs: 10_000 },
        );
        const proofTxB = await signAndSubmit(proofB.built);
        await waitForTx(provider, proofTxB, fundedB.scriptAddress);

        const trancheB1 = await buyerContract.getTrancheUtxo(proofTxB);
        const freezeB = await buyerContract.pauseTranche(trancheB1!.utxo, {
          ttlMs: 10_000,
        });
        const freezeTxB = await signAndSubmit(freezeB.built);
        await waitForTx(provider, freezeTxB, fundedB.scriptAddress);

        const trancheB2 = await buyerContract.getTrancheUtxo(freezeTxB);
        expect(trancheB2?.datum.pauseUsed).toBe(true);

        // Second pause is strictly rejected (non-chainable anti-griefing rule)
        await expect(
          buyerContract.pauseTranche(trancheB2!.utxo),
        ).rejects.toThrow();

        // Arbitrator resolves dispute in favor of Buyer
        const resolvedB = await arbContract.resolveDispute(
          trancheB2!.utxo,
          false,
          { recipientAddress: buyer.address, ttlMs: 10_000 },
        );
        const resolveTxB = await signAndSubmit(resolvedB);
        await waitForTx(provider, resolveTxB);
        expect(resolveTxB).toMatch(/^[0-9a-f]{64}$/);
      },
      900_000,
    );
  },
);

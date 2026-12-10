import { createHash } from "node:crypto";

import {
  credentialFromAddress,
  getBundledValidators,
  getTrancheStatus,
  hasBundledBlueprint,
} from "./contract.js";
import {
  type AequitasEnv,
  createAequitasContractFromEnv,
  createWalletFromEnv,
  DEPLOYMENT_FILE,
  loadDeployment,
  loadEnv,
  resolveNetwork,
  saveDeployment,
  topupOnDevnet,
  waitForTx,
  waitUntil,
} from "./node.js";
import { chainTime, launchSettings } from "./settings.js";

// CLI for Aequitas Protocol + ContractsLibrary Settings:
//
//   npm start                                               # status & deployment info
//   npx tsx src/cli.ts settings-init [delayMs]              # launch Settings NFT
//   npx tsx src/cli.ts pause | unpause                      # global emergency pause
//   npx tsx src/cli.ts list                                 # list live Aequitas tranches
//   npx tsx src/cli.ts fund <lovelace> [supplierAddr] [arbAddr] [deadlineSec] [reviewSec] [pauseSec]
//   npx tsx src/cli.ts submit-proof <txHash> <textOr64Hex>
//   npx tsx src/cli.ts freeze <txHash>
//   npx tsx src/cli.ts resolve <txHash> <supplier|buyer>
//   npx tsx src/cli.ts claim <txHash>
//   npx tsx src/cli.ts reclaim <txHash>

function resolveProofDigest(input: string): string {
  const trimmed = input.trim().replace(/^0x/i, "");
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) return trimmed.toLowerCase();
  return createHash("sha256").update(input, "utf-8").digest("hex");
}

async function printStatus(): Promise<void> {
  if (!hasBundledBlueprint()) {
    console.log("No blueprint bundled.");
    console.log(
      "Build the on-chain component first:  just -f ../on-chain/Justfile build",
    );
    return;
  }

  const { aequitas } = getBundledValidators();
  console.log("Bundled on-chain blueprint:");
  console.log(`  aequitas (spend):  ${aequitas.length} hex chars`);
  console.log("");

  const env = loadEnv();
  if (!env.ok) {
    console.log("To submit transactions, set the following (see .env.example):");
    for (const key of env.missing) console.log(`  - ${key}`);
    return;
  }

  console.log(
    `Network: ${env.env.network} (provider: ${env.env.provider.kind})`,
  );

  const deployment = loadDeployment();
  if (deployment === null) {
    console.log("Environment ready. No Settings instance yet; launch one with:");
    console.log("  npx tsx src/cli.ts settings-init");
    return;
  }
  const { contract, settings, wallet } = await createAequitasContractFromEnv({
    env: env.env,
    deployment,
  });
  const walletAddr = await wallet.getChangeAddress();
  const scriptInfo = contract.getScript();
  console.log(`Wallet address:          ${walletAddr}`);
  console.log(`Settings NFT Policy ID:  ${settings.ref.policyId}`);
  console.log(`Settings Script Address: ${settings.ref.address}`);
  console.log(`Aequitas Script Hash:    ${scriptInfo.scriptHash}`);
  console.log(`Aequitas Script Address: ${scriptInfo.scriptAddress}`);

  try {
    const state = await settings.read();
    console.log(`Settings state:          pause_protocol = ${state.paused}`);
    if (state.pending) {
      const at = new Date(state.pending.applyAfter).toISOString();
      console.log(
        `  pending proposal:      pause_protocol = ${state.pending.paused} (apply after ${at})`,
      );
    }
  } catch (err) {
    console.log(err instanceof Error ? err.message : String(err));
  }
}

function requireEnv(): AequitasEnv {
  if (!hasBundledBlueprint()) {
    throw new Error(
      "No blueprint bundled. Build on-chain first: just -f ../on-chain/Justfile build",
    );
  }
  const env = loadEnv();
  if (!env.ok) {
    throw new Error(
      `Missing required configuration: ${env.missing.join(", ")}. See .env.example.`,
    );
  }
  return env.env;
}

async function connect() {
  const env = requireEnv();
  const deployment = loadDeployment();
  if (deployment === null) {
    throw new Error(
      `No Settings instance (${DEPLOYMENT_FILE} missing). Launch one first: npx tsx src/cli.ts settings-init`,
    );
  }
  return createAequitasContractFromEnv({ env, deployment });
}

async function settingsInit(applyDelay: number): Promise<void> {
  const env = requireEnv();
  const { wallet, provider } = await createWalletFromEnv(env);

  const address = await wallet.getChangeAddress();
  if (await topupOnDevnet(provider, address, "10000")) {
    console.log(`Funded ${address.slice(0, 24)}… from the devnet faucet.`);
  }

  const network = await resolveNetwork(env, provider);
  const { built, deployment } = await launchSettings({
    provider,
    wallet,
    network,
    applyDelay,
  });
  await built.sign();
  await built.submit();
  const { txHash } = built;
  await waitForTx(provider, txHash, address);
  saveDeployment(deployment);

  const { contract, settings } = await createAequitasContractFromEnv({
    env,
    deployment,
  });
  const info = contract.getScript();
  console.log("Settings launched with pause_protocol = false.");
  console.log(`  tx:                      ${txHash}`);
  console.log(`  Settings Policy ID:      ${settings.ref.policyId}`);
  console.log(`  Settings Script Address: ${settings.ref.address}`);
  console.log(`  Aequitas Script Hash:    ${info.scriptHash}`);
  console.log(`  Aequitas Script Address: ${info.scriptAddress}`);
  console.log(`  Saved deployment to ${DEPLOYMENT_FILE}.`);
}

async function setPaused(paused: boolean): Promise<void> {
  const { settings, provider, wallet } = await connect();
  const address = await wallet.getChangeAddress();

  const state = await settings.read();
  if (state.paused === paused && state.pending === null) {
    console.log(`Already pause_protocol = ${paused}; nothing to do.`);
    return;
  }

  let applyAfter: number;
  if (state.pending?.paused === paused) {
    applyAfter = state.pending.applyAfter;
    console.log(`pause_protocol = ${paused} is already proposed; applying it.`);
  } else {
    const proposal = await settings.proposePaused(paused);
    await proposal.built.sign();
    await proposal.built.submit();
    const proposeTx = proposal.built.txHash;
    console.log(`Proposed pause_protocol = ${paused} (tx: ${proposeTx}).`);
    await waitForTx(provider, proposeTx, address);
    applyAfter = proposal.applyAfter;
  }

  console.log(`Waiting until ${new Date(applyAfter).toISOString()} to apply…`);
  await waitUntil(provider, applyAfter);

  const apply = await settings.apply();
  await apply.sign();
  await apply.submit();
  await waitForTx(provider, apply.txHash, address);
  console.log(`Applied: pause_protocol = ${paused} (tx: ${apply.txHash}).`);
}

async function listLiveTranches(): Promise<void> {
  const { contract, provider } = await connect();
  const now = await chainTime(provider);
  const tranches = await contract.listTranches();
  console.log(
    `Found ${tranches.length} live tranche(s) at ${contract.getScript().scriptAddress}:`,
  );
  for (const { utxo, datum } of tranches) {
    const status = getTrancheStatus(datum, now);
    console.log(
      `  • ${utxo.input.txHash}#${utxo.input.outputIndex} | ${datum.amountLovelace} lovelace | status=${status} | pauseUsed=${datum.pauseUsed}`,
    );
  }
}

async function fund(args: string[]): Promise<void> {
  const [
    lovelaceStr,
    supplierAddrArg,
    arbAddrArg,
    deadlineSecStr = "3600",
    reviewSecStr = "120",
    pauseSecStr = "300",
  ] = args;
  if (!lovelaceStr) {
    throw new Error(
      "usage: fund <lovelace> [supplierAddr] [arbitratorAddr] [deadlineSec] [reviewSec] [pauseSec]",
    );
  }

  const { contract, wallet, provider } = await connect();
  const myAddr = await wallet.getChangeAddress();
  await topupOnDevnet(provider, myAddr, "10000");

  const now = await chainTime(provider);
  const buyer = credentialFromAddress(myAddr);
  const supplier = credentialFromAddress(supplierAddrArg ?? myAddr);
  const arbitrator = credentialFromAddress(arbAddrArg ?? myAddr);

  const { built, scriptAddress } = await contract.fundTranche({
    buyer,
    supplier,
    arbitrator,
    amountLovelace: BigInt(lovelaceStr),
    deliveryDeadline: now + Number(deadlineSecStr) * 1000,
    reviewWindowMs: Number(reviewSecStr) * 1000,
    maxPauseDurationMs: Number(pauseSecStr) * 1000,
  });
  await built.sign();
  await built.submit();
  await waitForTx(provider, built.txHash, scriptAddress);

  console.log(`Aequitas tranche funded (${lovelaceStr} lovelace).`);
  console.log(`  tx:             ${built.txHash}`);
  console.log(`  script address: ${scriptAddress}`);
}

async function submitProof(txHash: string, rawProof: string): Promise<void> {
  const { contract, provider } = await connect();
  const found = await contract.getTrancheUtxo(txHash);
  if (!found) throw new Error(`No Aequitas tranche UTxO found in tx ${txHash}`);

  const digest = resolveProofDigest(rawProof);
  const { built, nextDatum } = await contract.submitProof(found.utxo, digest);
  await built.sign();
  await built.submit();
  await waitForTx(provider, built.txHash, found.utxo.output.address);

  console.log(`Delivery proof anchored (SHA-256: ${digest}).`);
  console.log(`  tx:              ${built.txHash}`);
  console.log(
    `  claimable after: ${new Date(nextDatum.claimableAfter).toISOString()}`,
  );
}

async function freeze(txHash: string): Promise<void> {
  const { contract, provider } = await connect();
  const found = await contract.getTrancheUtxo(txHash);
  if (!found) throw new Error(`No Aequitas tranche UTxO found in tx ${txHash}`);

  const { built, nextDatum } = await contract.pauseTranche(found.utxo);
  await built.sign();
  await built.submit();
  await waitForTx(provider, built.txHash, found.utxo.output.address);

  console.log("One-time Fair-Hold dispute freeze activated.");
  console.log(`  tx:           ${built.txHash}`);
  console.log(
    `  auto-expires: ${new Date(nextDatum.pauseUntil!).toISOString()}`,
  );
}

async function resolve(txHash: string, target: string): Promise<void> {
  if (target !== "supplier" && target !== "buyer") {
    throw new Error("usage: resolve <txHash> <supplier|buyer>");
  }
  const { contract, provider } = await connect();
  const found = await contract.getTrancheUtxo(txHash);
  if (!found) throw new Error(`No Aequitas tranche UTxO found in tx ${txHash}`);

  const built = await contract.resolveDispute(
    found.utxo,
    target === "supplier",
  );
  await built.sign();
  await built.submit();
  await waitForTx(provider, built.txHash);

  console.log(`Dispute resolved in favor of ${target} (tx: ${built.txHash}).`);
}

async function claim(txHash: string): Promise<void> {
  const { contract, provider, wallet } = await connect();
  const found = await contract.getTrancheUtxo(txHash);
  if (!found) throw new Error(`No Aequitas tranche UTxO found in tx ${txHash}`);

  const built = await contract.claimTranche(found.utxo, {
    recipientAddress: await wallet.getChangeAddress(),
  });
  await built.sign();
  await built.submit();
  await waitForTx(provider, built.txHash);

  console.log(`Tranche claimed by supplier (tx: ${built.txHash}).`);
}

async function reclaim(txHash: string): Promise<void> {
  const { contract, provider, wallet } = await connect();
  const found = await contract.getTrancheUtxo(txHash);
  if (!found) throw new Error(`No Aequitas tranche UTxO found in tx ${txHash}`);

  const built = await contract.reclaimExpired(found.utxo, {
    recipientAddress: await wallet.getChangeAddress(),
  });
  await built.sign();
  await built.submit();
  await waitForTx(provider, built.txHash);

  console.log(`Expired tranche reclaimed by buyer (tx: ${built.txHash}).`);
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);

  switch (command) {
    case undefined:
    case "status":
      await printStatus();
      break;
    case "settings-init": {
      const delay = Number(args[0] ?? "0");
      if (!Number.isSafeInteger(delay) || delay < 0) {
        throw new Error("usage: settings-init [applyDelayMs]");
      }
      await settingsInit(delay);
      break;
    }
    case "pause":
      await setPaused(true);
      break;
    case "unpause":
      await setPaused(false);
      break;
    case "list":
      await listLiveTranches();
      break;
    case "fund":
      await fund(args);
      break;
    case "submit-proof":
      if (args.length < 2) {
        throw new Error("usage: submit-proof <txHash> <documentTextOr64Hex>");
      }
      await submitProof(args[0]!, args[1]!);
      break;
    case "freeze":
      if (args.length < 1) throw new Error("usage: freeze <txHash>");
      await freeze(args[0]!);
      break;
    case "resolve":
      if (args.length < 2) {
        throw new Error("usage: resolve <txHash> <supplier|buyer>");
      }
      await resolve(args[0]!, args[1]!);
      break;
    case "claim":
      if (args.length < 1) throw new Error("usage: claim <txHash>");
      await claim(args[0]!);
      break;
    case "reclaim":
      if (args.length < 1) throw new Error("usage: reclaim <txHash>");
      await reclaim(args[0]!);
      break;
    default:
      throw new Error(
        `Unknown command "${command}". Use: status | settings-init | pause | unpause | list | fund | submit-proof | freeze | resolve | claim | reclaim`,
      );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

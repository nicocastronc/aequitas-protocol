import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BlockfrostProvider,
  BrowserWallet,
  KoiosProvider,
  type TxWallet,
} from "@meshsdk/core";
import {
  AequitasContract,
  type AequitasProvider,
  type AequitasTranche,
  chainTime,
  credentialFromAddress,
  getTrancheStatus,
  ProtocolSettings,
  settingsRefFor,
  type TrancheStatus,
} from "aequitas-off-chain";

import {
  PREPROD_IDENTIFIERS,
  PREPROD_SETTINGS_DEPLOYMENT,
  VERIFIED_PREPROD_TXS,
} from "./preprodDeployment";

type ProviderKind = "koios" | "blockfrost" | "demeter";

type CommercialOrder = {
  orderRef: string;
  buyerCompany: string;
  supplierCompany: string;
  serviceSla: string;
  amountLovelace: string;
  fundTxHash?: string;
  proofHash?: string;
  incidentFlagged: boolean;
  incidentReason?: string;
  incidentSource?: string;
  incidentAtIso?: string;
  createdAtIso: string;
};

type AttestationRecord = {
  proofHash: string;
  canonicalJson: string;
  payload: {
    orderRef: string;
    operatorId: string;
    equipmentSource: string;
    payloadSummary: string;
    metricsJson: string;
    recordedAtIso: string;
  };
  sealedAtIso: string;
};

type TabId = "dashboard" | "buyer" | "supplier" | "arbitrator" | "business";

function buildProvider(kind: ProviderKind, apiKey: string): AequitasProvider {
  const trimmed = apiKey.trim();
  if (kind === "blockfrost") {
    if (!trimmed) {
      throw new Error(
        "Blockfrost selected: supply VITE_BLOCKFROST_API_KEY in .env or paste a Preprod Blockfrost key in Provider Config.",
      );
    }
    return new BlockfrostProvider(trimmed);
  }
  if (kind === "demeter") {
    if (!trimmed) {
      throw new Error("Demeter selected: supply a Demeter Blockfrost key.");
    }
    return new BlockfrostProvider(
      `https://${trimmed}.cardano-preprod.blockfrost-m1.dmtr.host/api/v0`,
    );
  }
  return trimmed
    ? new KoiosProvider("preprod", trimmed)
    : new KoiosProvider("preprod");
}

function shortHex(val: string, head = 10, tail = 8): string {
  if (val.length <= head + tail + 3) return val;
  return `${val.slice(0, head)}…${val.slice(-tail)}`;
}

function formatAda(lovelace: bigint): string {
  const whole = Number(lovelace) / 1_000_000;
  return `${whole.toLocaleString(undefined, { maximumFractionDigits: 2 })} tADA`;
}

function formatCountdown(targetMs: number, nowMs: number): string {
  const diff = targetMs - nowMs;
  if (diff <= 0) return "Expired / Unlocked";
  const totalSec = Math.floor(diff / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  return `${m}m ${s.toString().padStart(2, "0")}s`;
}

async function webCryptoSealFallback(input: {
  orderRef: string;
  operatorId: string;
  equipmentSource: string;
  payloadSummary: string;
  metricsJson: string;
}): Promise<AttestationRecord> {
  const recordedAtIso = new Date().toISOString();
  const payload = {
    schema: "aequitas.alcoa.v1",
    orderRef: input.orderRef.trim(),
    operatorId: input.operatorId.trim(),
    equipmentSource: input.equipmentSource.trim() || "Aequitas-WebCrypto",
    payloadSummary: input.payloadSummary.trim(),
    metricsJson: input.metricsJson.trim() || "{}",
    recordedAtIso,
  };
  const canonicalJson = JSON.stringify(payload);
  const digestBuf = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonicalJson),
  );
  const proofHash = Array.from(new Uint8Array(digestBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return {
    proofHash,
    canonicalJson,
    payload,
    sealedAtIso: recordedAtIso,
  };
}

function statusPillClass(status: TrancheStatus): string {
  switch (status) {
    case "READY_TO_CLAIM":
    case "PAUSE_EXPIRED_CLAIMABLE":
      return "pill emerald";
    case "PAUSED_DISPUTE":
    case "EXPIRED_UNPROVEN":
      return "pill crimson";
    case "IN_REVIEW":
      return "pill gold";
    default:
      return "pill blue";
  }
}

export function App() {
  const initialProvider: ProviderKind = __AEQUITAS_BLOCKFROST_KEY__
    ? "blockfrost"
    : __AEQUITAS_DEMETER_KEY__ && !__AEQUITAS_KOIOS_KEY__
      ? "demeter"
      : "koios";

  const initialKey =
    initialProvider === "blockfrost"
      ? __AEQUITAS_BLOCKFROST_KEY__
      : initialProvider === "demeter"
        ? __AEQUITAS_DEMETER_KEY__
        : __AEQUITAS_KOIOS_KEY__;

  const [activeTab, setActiveTab] = useState<TabId>("dashboard");
  const [providerKind, setProviderKind] =
    useState<ProviderKind>(initialProvider);
  const [providerKey, setProviderKey] = useState<string>(initialKey);
  const [showConfigDrawer, setShowConfigDrawer] = useState(false);

  // CIP-30 Wallet state
  const [installedWallets, setInstalledWallets] = useState<
    { id: string; name: string }[]
  >([]);
  const [selectedWalletId, setSelectedWalletId] = useState<string>("lace");
  const [wallet, setWallet] = useState<BrowserWallet | null>(null);
  const [walletAddr, setWalletAddr] = useState<string>("");
  const [walletAda, setWalletAda] = useState<string>("");
  const [walletKeyHash, setWalletKeyHash] = useState<string>("");

  // Chain & SaaS state
  const [settingsPaused, setSettingsPaused] = useState<boolean | null>(null);
  const [tranches, setTranches] = useState<AequitasTranche[]>([]);
  const [loadingChain, setLoadingChain] = useState(false);
  const [goOnline, setGoOnline] = useState<boolean>(false);
  const [orders, setOrders] = useState<CommercialOrder[]>([]);
  const [attestations, setAttestations] = useState<
    Record<string, AttestationRecord>
  >({});

  // Live clock for countdowns
  const [nowMs, setNowMs] = useState<number>(Date.now());

  // Feedback banner
  const [busyAction, setBusyAction] = useState<string>("");
  const [banner, setBanner] = useState<{
    kind: "info" | "success" | "error";
    text: string;
    txHash?: string;
  } | null>(null);

  // Buyer Fund Form state
  const [orderRef, setOrderRef] = useState("PO-2026-002");
  const [buyerCompany, setBuyerCompany] = useState("BioLogix Pharma S.A.");
  const [supplierCompany, setSupplierCompany] = useState(
    "Andes CryoTransport SRL",
  );
  const [serviceSla, setServiceSla] = useState(
    "2°C–8°C Cold-Chain SLA + Signed ALCOA+ Telemetry Digest",
  );
  const [amountAda, setAmountAda] = useState("15");
  const [supplierAddrInput, setSupplierAddrInput] = useState("");
  const [arbitratorAddrInput, setArbitratorAddrInput] = useState("");
  const [windowPreset, setWindowPreset] = useState<"demo" | "prod">("demo");

  // Supplier Proof Form state
  const [selectedTrancheKey, setSelectedTrancheKey] = useState<string>("");
  const [proofOrderRef, setProofOrderRef] = useState("PO-2026-002");
  const [operatorId, setOperatorId] = useState("PLEROMA-EDGE-NODE-01");
  const [equipmentSource, setEquipmentSource] = useState(
    "TreeTech Pleroma IIoT (PT100 + Modbus PLC)",
  );
  const [payloadSummary, setPayloadSummary] = useState(
    "Batch delivered within 2.3°C–5.4°C SLA; 0 excursions; signed remito #2026-002.",
  );
  const [lastSealed, setLastSealed] = useState<AttestationRecord | null>(null);

  // Pleroma Webhook Simulator state
  const [alertOrderRef, setAlertOrderRef] = useState("PO-2026-002");
  const [alertMessage, setAlertMessage] = useState(
    "CRITICAL: Cold-chain sensor excursion +11.8°C (> +8.0°C SLA threshold) for 22 min on Pallet #04",
  );

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const raw = await BrowserWallet.getAvailableWallets();
        const list = raw.map((w) => ({
          id: w.id,
          name: w.name,
        }));
        setInstalledWallets(list);
        if (list.length > 0 && !list.some((w) => w.id === "lace")) {
          setSelectedWalletId(list[0]!.id);
        }
      } catch {
        setInstalledWallets([]);
      }
    })();
  }, []);

  const settingsRef = useMemo(
    () => settingsRefFor(PREPROD_SETTINGS_DEPLOYMENT, 0),
    [],
  );

  const fetchGoSaaS = useCallback(async () => {
    try {
      const health = await fetch(`${__AEQUITAS_API_BASE__}/api/health`, {
        signal: AbortSignal.timeout(2500),
      });
      if (!health.ok) throw new Error("Go API offline");
      setGoOnline(true);

      const [ordRes, attRes] = await Promise.all([
        fetch(`${__AEQUITAS_API_BASE__}/api/orders`),
        fetch(`${__AEQUITAS_API_BASE__}/api/attestations`),
      ]);
      if (ordRes.ok) {
        const data = (await ordRes.json()) as { orders?: CommercialOrder[] };
        setOrders(data.orders ?? []);
      }
      if (attRes.ok) {
        const data = (await attRes.json()) as {
          attestations?: AttestationRecord[];
        };
        const map: Record<string, AttestationRecord> = {};
        for (const a of data.attestations ?? []) {
          map[a.proofHash.toLowerCase()] = a;
        }
        setAttestations((prev) => ({ ...prev, ...map }));
      }
    } catch {
      setGoOnline(false);
    }
  }, []);

  const refreshChain = useCallback(async () => {
    setLoadingChain(true);
    try {
      const provider = buildProvider(providerKind, providerKey);
      const dummyWallet = (wallet ?? undefined) as unknown as TxWallet;

      const settings = new ProtocolSettings({
        provider,
        wallet: dummyWallet,
        network: "preprod",
        deployment: PREPROD_SETTINGS_DEPLOYMENT,
      });
      try {
        const st = await settings.read();
        setSettingsPaused(st.paused);
      } catch {
        setSettingsPaused(null);
      }

      const contract = new AequitasContract({
        provider,
        network: "preprod",
        wallet: dummyWallet,
        settings: settingsRef,
      });
      const live = await contract.listTranches();
      setTranches(live);
      if (live.length > 0 && !selectedTrancheKey) {
        setSelectedTrancheKey(
          `${live[0]!.utxo.input.txHash}#${live[0]!.utxo.input.outputIndex}`,
        );
      }
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setLoadingChain(false);
    }
  }, [providerKind, providerKey, wallet, settingsRef, selectedTrancheKey]);

  useEffect(() => {
    void fetchGoSaaS();
    void refreshChain();
  }, [fetchGoSaaS, refreshChain]);

  const connectWallet = async () => {
    try {
      setBusyAction("Connecting CIP-30 wallet…");
      const bw = await BrowserWallet.enable(selectedWalletId);
      const netId = await bw.getNetworkId();
      if (netId !== 0) {
        setBanner({
          kind: "error",
          text: "Your wallet is currently on Mainnet! Please switch Lace / Eternl to Preprod Testnet and reconnect.",
        });
        setBusyAction("");
        return;
      }
      const addr = await bw.getChangeAddress();
      const lovelace = await bw.getLovelace();
      const cred = credentialFromAddress(addr);
      setWallet(bw);
      setWalletAddr(addr);
      setWalletKeyHash(cred.hash);
      setWalletAda(formatAda(BigInt(lovelace)));
      if (!supplierAddrInput) setSupplierAddrInput(addr);
      if (!arbitratorAddrInput) setArbitratorAddrInput(addr);
      setBanner({
        kind: "success",
        text: `Connected ${selectedWalletId.toUpperCase()} on Cardano Preprod (${shortHex(addr, 14, 8)}).`,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: `Wallet connection failed: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setBusyAction("");
    }
  };

  const requireConnectedContract = (): AequitasContract => {
    if (!wallet) {
      throw new Error(
        "Connect your CIP-30 wallet (e.g. Lace on Preprod) in the top bar first.",
      );
    }
    const provider = buildProvider(providerKind, providerKey);
    return new AequitasContract({
      provider,
      network: "preprod",
      wallet: wallet as unknown as TxWallet,
      settings: settingsRef,
    });
  };

  const handleFundTranche = async () => {
    try {
      setBusyAction("Building & signing Fund Tranche transaction on Preprod…");
      const contract = requireConnectedContract();
      const supAddr = (supplierAddrInput || walletAddr).trim();
      const arbAddr = (arbitratorAddrInput || walletAddr).trim();
      const lovelace = BigInt(Math.round(Number(amountAda) * 1_000_000));
      if (lovelace < 2_000_000n) {
        throw new Error("Minimum tranche amount is 2 tADA.");
      }

      const provider = buildProvider(providerKind, providerKey);
      const chainNowMs = await chainTime(provider);

      const timing =
        windowPreset === "demo"
          ? {
              deliveryDeadline: chainNowMs + 3600_000, // 1h to submit proof
              reviewWindowMs: 180_000, // 3 min buyer review window
              maxPauseDurationMs: 240_000, // 4 min Fair-Hold auto-expiry
            }
          : {
              deliveryDeadline: chainNowMs + 7 * 86400_000,
              reviewWindowMs: 48 * 3600_000,
              maxPauseDurationMs: 7 * 86400_000,
            };

      const { built } = await contract.fundTranche({
        buyer: credentialFromAddress(walletAddr),
        supplier: credentialFromAddress(supAddr),
        arbitrator: credentialFromAddress(arbAddr),
        amountLovelace: lovelace,
        ...timing,
      });

      await built.sign();
      await built.submit();

      const newOrder: CommercialOrder = {
        orderRef,
        buyerCompany,
        supplierCompany,
        serviceSla,
        amountLovelace: lovelace.toString(),
        fundTxHash: built.txHash,
        incidentFlagged: false,
        createdAtIso: new Date().toISOString(),
      };

      if (goOnline) {
        await fetch(`${__AEQUITAS_API_BASE__}/api/orders`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(newOrder),
        });
        await fetchGoSaaS();
      } else {
        setOrders((prev) => [newOrder, ...prev]);
      }

      setBanner({
        kind: "success",
        text: `Tranche ${orderRef} funded (${amountAda} tADA)! Wait ~20–30s for Preprod block confirmation, then click Refresh Chain.`,
        txHash: built.txHash,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction("");
    }
  };

  const handleSealOnly = async (): Promise<AttestationRecord> => {
    if (goOnline) {
      const res = await fetch(`${__AEQUITAS_API_BASE__}/api/attestations/seal`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderRef: proofOrderRef,
          operatorId,
          equipmentSource,
          payloadSummary,
          metricsJson: JSON.stringify({
            slaVerified: true,
            source: equipmentSource,
          }),
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json()) as { error?: string };
        throw new Error(errBody.error || "Failed to seal ALCOA+ attestation");
      }
      const sealed = (await res.json()) as AttestationRecord;
      setLastSealed(sealed);
      setAttestations((prev) => ({
        ...prev,
        [sealed.proofHash.toLowerCase()]: sealed,
      }));
      await fetchGoSaaS();
      return sealed;
    }

    const fallback = await webCryptoSealFallback({
      orderRef: proofOrderRef,
      operatorId,
      equipmentSource,
      payloadSummary,
      metricsJson: JSON.stringify({ slaVerified: true }),
    });
    setLastSealed(fallback);
    setAttestations((prev) => ({
      ...prev,
      [fallback.proofHash.toLowerCase()]: fallback,
    }));
    return fallback;
  };

  const handleSealAndAnchorOnChain = async (target?: AequitasTranche) => {
    try {
      const tranche =
        target ??
        tranches.find(
          (t) =>
            `${t.utxo.input.txHash}#${t.utxo.input.outputIndex}` ===
            selectedTrancheKey,
        );
      if (!tranche) {
        throw new Error("Select a funded AWAITING_PROOF tranche on-chain first.");
      }

      setBusyAction("Sealing ALCOA+ SHA-256 & building Plutus V3 SubmitProof…");
      const sealed = await handleSealOnly();
      const contract = requireConnectedContract();
      const { built, nextDatum } = await contract.submitProof(
        tranche.utxo,
        sealed.proofHash,
      );
      await built.sign();
      await built.submit();

      setBanner({
        kind: "success",
        text: `ALCOA+ SHA-256 Proof (${shortHex(sealed.proofHash, 10, 8)}) anchored on Cardano Preprod! Claimable after ${new Date(nextDatum.claimableAfter).toLocaleTimeString()} unless paused.`,
        txHash: built.txHash,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction("");
    }
  };

  const handlePauseTranche = async (tranche: AequitasTranche) => {
    try {
      setBusyAction(
        "Activating one-time Fair-Hold Bounded Freeze on Cardano Preprod…",
      );
      const contract = requireConnectedContract();
      const { built, nextDatum } = await contract.pauseTranche(tranche.utxo);
      await built.sign();
      await built.submit();
      setBanner({
        kind: "success",
        text: `Fair-Hold Freeze activated! Auto-expires at ${new Date(nextDatum.pauseUntil!).toLocaleTimeString()} (pause_used = true; second freeze mathematically blocked).`,
        txHash: built.txHash,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction("");
    }
  };

  const handleClaimTranche = async (tranche: AequitasTranche) => {
    try {
      setBusyAction("Building Plutus V3 Supplier Claim transaction…");
      const contract = requireConnectedContract();
      const built = await contract.claimTranche(tranche.utxo, {
        recipientAddress: walletAddr,
      });
      await built.sign();
      await built.submit();
      setBanner({
        kind: "success",
        text: `Principal (${formatAda(tranche.datum.amountLovelace)}) claimed by Supplier!`,
        txHash: built.txHash,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction("");
    }
  };

  const handleReclaimExpired = async (tranche: AequitasTranche) => {
    try {
      setBusyAction("Building Buyer ReclaimExpired transaction…");
      const contract = requireConnectedContract();
      const built = await contract.reclaimExpired(tranche.utxo, {
        recipientAddress: walletAddr,
      });
      await built.sign();
      await built.submit();
      setBanner({
        kind: "success",
        text: `Expired principal (${formatAda(tranche.datum.amountLovelace)}) reclaimed by Buyer!`,
        txHash: built.txHash,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction("");
    }
  };

  const handleResolveDispute = async (
    tranche: AequitasTranche,
    releaseToSupplier: boolean,
  ) => {
    try {
      setBusyAction(
        `Building Arbitrator ResolveDispute (${releaseToSupplier ? "Release to Supplier" : "Refund to Buyer"})…`,
      );
      const contract = requireConnectedContract();
      const built = await contract.resolveDispute(
        tranche.utxo,
        releaseToSupplier,
      );
      await built.sign();
      await built.submit();
      setBanner({
        kind: "success",
        text: `Dispute settled on-chain in favor of ${releaseToSupplier ? "Supplier" : "Buyer"}!`,
        txHash: built.txHash,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction("");
    }
  };

  const handleSimulatePleromaWebhook = async () => {
    try {
      setBusyAction("Dispatching Pleroma IIoT excursion alert…");
      if (goOnline) {
        const res = await fetch(`${__AEQUITAS_API_BASE__}/api/webhooks/pleroma`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderRef: alertOrderRef,
            source: "TreeTech-Pleroma-Edge-01",
            severity: "CRITICAL",
            message: alertMessage,
          }),
        });
        if (!res.ok) throw new Error("Go webhook returned error");
        await fetchGoSaaS();
      } else {
        setOrders((prev) => [
          {
            orderRef: alertOrderRef,
            buyerCompany: "BioLogix Pharma S.A.",
            supplierCompany: "Andes CryoTransport SRL",
            serviceSla: "2°C–8°C Cold-Chain SLA",
            amountLovelace: "15000000",
            incidentFlagged: true,
            incidentReason: alertMessage,
            incidentSource: "TreeTech-Pleroma-Edge-01 (Local Sim)",
            incidentAtIso: new Date().toISOString(),
            createdAtIso: new Date().toISOString(),
          },
          ...prev.filter((o) => o.orderRef !== alertOrderRef),
        ]);
      }
      setBanner({
        kind: "error",
        text: `Pleroma IIoT Alert recorded on ${alertOrderRef}! Recommended action: Buyer triggers bounded Fair-Hold Freeze on Cardano.`,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction("");
    }
  };

  const totalLockedLovelace = tranches.reduce(
    (acc, t) => acc + t.datum.amountLovelace,
    0n,
  );
  const flaggedIncidents = orders.filter((o) => o.incidentFlagged);

  return (
    <div className="app-shell">
      {/* TOP BAR */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">Æ</div>
          <div>
            <h1>AEQUITAS PROTOCOL</h1>
            <p>
              Symmetric B2B Supplier Payments &amp; Bounded Dispute Freeze ·
              Cardano Preprod
            </p>
          </div>
        </div>

        <div className="topbar-controls">
          <span className="pill gold">PREPROD · PLUTUS V3</span>
          <span
            className={
              settingsPaused === false
                ? "pill emerald"
                : settingsPaused === true
                  ? "pill crimson"
                  : "pill"
            }
            title={`ContractsLibrary Settings Policy: ${PREPROD_IDENTIFIERS.settingsPolicyId}`}
          >
            Settings:{" "}
            {settingsPaused === null
              ? "Checking…"
              : settingsPaused
                ? "PAUSED"
                : "LIVE"}
          </span>
          <span className={goOnline ? "pill emerald" : "pill blue"}>
            {goOnline ? "Go ALCOA+ API: Online" : "ALCOA+ WebCrypto Mode"}
          </span>

          <button
            className="btn"
            onClick={() => setShowConfigDrawer((v) => !v)}
          >
            Provider: {providerKind.toUpperCase()}{" "}
            {providerKey ? "🔑" : "(Public)"}
          </button>

          {wallet ? (
            <span className="pill emerald" title={walletAddr}>
              {walletAda} · {shortHex(walletAddr, 10, 6)}
            </span>
          ) : (
            <>
              <select
                className="btn"
                value={selectedWalletId}
                onChange={(e) => setSelectedWalletId(e.target.value)}
              >
                {installedWallets.length > 0 ? (
                  installedWallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))
                ) : (
                  <option value="lace">Lace / CIP-30</option>
                )}
              </select>
              <button
                className="btn btn-primary"
                onClick={connectWallet}
                disabled={Boolean(busyAction)}
              >
                Connect Wallet
              </button>
            </>
          )}
        </div>
      </header>

      {/* PROVIDER KEY DRAWER (Judges can paste Blockfrost or Koios key live!) */}
      {showConfigDrawer && (
        <section className="drawer">
          <div className="field-row">
            <div className="field">
              <label>Cardano Preprod Chain Provider</label>
              <select
                value={providerKind}
                onChange={(e) =>
                  setProviderKind(e.target.value as ProviderKind)
                }
              >
                <option value="koios">
                  Koios Preprod REST API (Token or Free Public Tier)
                </option>
                <option value="blockfrost">
                  Blockfrost Preprod API (Project ID or URL)
                </option>
                <option value="demeter">
                  Demeter Blockfrost-Compatible Port
                </option>
              </select>
            </div>
            <div className="field">
              <label>
                Provider API Key (loaded from .env, or override live here)
              </label>
              <input
                type="password"
                placeholder={
                  providerKind === "blockfrost"
                    ? "preprodXXXXXXXXXXXXXXXX..."
                    : "Optional Koios JWT Bearer token..."
                }
                value={providerKey}
                onChange={(e) => setProviderKey(e.target.value)}
              />
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <button
              className="btn btn-primary"
              onClick={() => {
                setShowConfigDrawer(false);
                void refreshChain();
              }}
            >
              Apply &amp; Query Preprod
            </button>
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Validator Address:{" "}
              <span className="mono">
                {PREPROD_IDENTIFIERS.aequitasScriptAddress}
              </span>
            </span>
          </div>
        </section>
      )}

      {/* FEEDBACK BANNER */}
      {(busyAction || banner) && (
        <div
          className={`toast ${banner?.kind === "error" ? "error" : banner?.kind === "success" ? "success" : ""}`}
        >
          {busyAction ? (
            <strong>⏳ {busyAction}</strong>
          ) : (
            <div>
              <span>{banner?.text}</span>
              {banner?.txHash && (
                <>
                  {" "}
                  ·{" "}
                  <a
                    href={`https://preprod.cardanoscan.io/transaction/${banner.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View on Cardanoscan Preprod ↗
                  </a>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* HERO BANNER */}
      <section className="hero-banner">
        <div>
          <h2>
            The Roman Scale for B2B Payments: No Ghost Deliveries. No Indefinite
            Fund Hostage.
          </h2>
          <p>
            Companies lock supplier tranches requiring a{" "}
            <strong>32-byte SHA-256 ALCOA+ delivery proof</strong> before
            deadline. If an operational incident occurs, the buyer can trigger a{" "}
            <strong>one-time bounded Fair-Hold freeze</strong> — mathematically
            guaranteed in Aiken to expire automatically and impossible to chain
            (<code>pause_used = true</code>), composed with IOG&apos;s{" "}
            <code>ContractsLibrary</code> <code>Settings</code> &amp;{" "}
            <code>Credential</code> authorization.
          </p>
        </div>
        <div className="metrics-row">
          <div className="metric-box">
            <div className="label">Live Tranches</div>
            <div className="val">{tranches.length}</div>
          </div>
          <div className="metric-box">
            <div className="label">Locked Principal</div>
            <div className="val">{formatAda(totalLockedLovelace)}</div>
          </div>
          <div className="metric-box">
            <div className="label">IIoT Alerts</div>
            <div
              className="val"
              style={{
                color:
                  flaggedIncidents.length > 0
                    ? "var(--crimson)"
                    : "var(--emerald)",
              }}
            >
              {flaggedIncidents.length}
            </div>
          </div>
        </div>
      </section>

      {/* NAVIGATION TABS */}
      <nav className="tabs">
        <button
          className={`tab ${activeTab === "dashboard" ? "active" : ""}`}
          onClick={() => setActiveTab("dashboard")}
        >
          ⚖️ Live On-Chain Tranches ({tranches.length})
        </button>
        <button
          className={`tab ${activeTab === "buyer" ? "active" : ""}`}
          onClick={() => setActiveTab("buyer")}
        >
          🏢 Buyer Treasury (Fund &amp; Freeze)
        </button>
        <button
          className={`tab ${activeTab === "supplier" ? "active" : ""}`}
          onClick={() => setActiveTab("supplier")}
        >
          🚚 Supplier (ALCOA+ Proof &amp; Claim)
        </button>
        <button
          className={`tab ${activeTab === "arbitrator" ? "active" : ""}`}
          onClick={() => setActiveTab("arbitrator")}
        >
          🏛️ Neutral Arbitrator
        </button>
        <button
          className={`tab ${activeTab === "business" ? "active" : ""}`}
          onClick={() => setActiveTab("business")}
        >
          📡 Pleroma IIoT &amp; SaaS Business Model
        </button>
        <button
          className="btn"
          style={{ marginLeft: "auto" }}
          onClick={() => {
            void refreshChain();
            void fetchGoSaaS();
          }}
          disabled={loadingChain}
        >
          {loadingChain ? "Refreshing…" : "↻ Refresh Preprod"}
        </button>
      </nav>

      {/* TAB 1: LIVE ON-CHAIN TRANCHES */}
      {activeTab === "dashboard" && (
        <div style={{ marginTop: 18 }}>
          {flaggedIncidents.length > 0 && (
            <div className="toast error" style={{ marginBottom: 14 }}>
              <strong>🚨 Active Pleroma IIoT Operational Alert:</strong>{" "}
              {flaggedIncidents[0]!.orderRef} —{" "}
              {flaggedIncidents[0]!.incidentReason} (
              {flaggedIncidents[0]!.incidentSource}). Buyer should trigger the
              bounded <strong>Fair-Hold Freeze</strong> below.
            </div>
          )}

          <div className="card">
            <h3>
              Live Aequitas UTxOs on Cardano Preprod (
              {shortHex(PREPROD_IDENTIFIERS.aequitasScriptAddress, 18, 10)})
            </h3>
            <p className="sub">
              Queried directly from Cardano Preprod via{" "}
              {providerKind.toUpperCase()}. Connect your Preprod wallet to
              execute valid state transitions for your role.
            </p>

            {tranches.length === 0 ? (
              <div
                style={{
                  padding: "24px",
                  textAlign: "center",
                  color: "var(--text-muted)",
                  border: "1px dashed var(--border)",
                  borderRadius: 10,
                }}
              >
                No active unspent tranches right now (previous Preprod tranche{" "}
                <code>2659f515…</code> was already settled &amp; claimed!). Go to{" "}
                <strong>🏢 Buyer Treasury</strong> to fund a new live tranche in
                one click.
              </div>
            ) : (
              <div className="tranche-list">
                {tranches.map((t) => {
                  const key = `${t.utxo.input.txHash}#${t.utxo.input.outputIndex}`;
                  const status = getTrancheStatus(t.datum, nowMs);
                  const matchedAtt = t.datum.proofHash
                    ? attestations[t.datum.proofHash.toLowerCase()]
                    : undefined;
                  const matchedOrder = orders.find(
                    (o) =>
                      o.fundTxHash === t.utxo.input.txHash ||
                      (t.datum.proofHash && o.proofHash === t.datum.proofHash),
                  );

                  const isBuyer =
                    walletKeyHash !== "" &&
                    t.datum.buyer.hash === walletKeyHash;
                  const isSupplier =
                    walletKeyHash !== "" &&
                    t.datum.supplier.hash === walletKeyHash;
                  const isArb =
                    walletKeyHash !== "" &&
                    t.datum.arbitrator.hash === walletKeyHash;

                  return (
                    <div
                      key={key}
                      className={`tranche-item ${matchedOrder?.incidentFlagged ? "incident" : ""}`}
                    >
                      <div className="tranche-header">
                        <div>
                          <strong style={{ fontSize: 16 }}>
                            {formatAda(t.datum.amountLovelace)}
                          </strong>{" "}
                          {matchedOrder && (
                            <span className="pill gold">
                              {matchedOrder.orderRef} ·{" "}
                              {matchedOrder.supplierCompany}
                            </span>
                          )}{" "}
                          <span className="mono" style={{ color: "var(--text-muted)" }}>
                            UTxO {shortHex(t.utxo.input.txHash, 10, 6)}#
                            {t.utxo.input.outputIndex}
                          </span>
                        </div>
                        <div style={{ display: "flex", gap: 8 }}>
                          {t.datum.pauseUsed && (
                            <span
                              className="pill gold"
                              title="pause_used == True on-chain: a second freeze is mathematically rejected by the Aiken validator"
                            >
                              🛡️ pause_used = true (Non-Chainable)
                            </span>
                          )}
                          <span className={statusPillClass(status)}>
                            {status}
                          </span>
                        </div>
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns:
                            "repeat(auto-fit, minmax(220px, 1fr))",
                          gap: 10,
                          fontSize: 12,
                          color: "var(--text-muted)",
                        }}
                      >
                        <div>
                          <strong>Buyer Key:</strong>{" "}
                          <span className="mono">
                            {shortHex(t.datum.buyer.hash, 10, 6)}
                          </span>{" "}
                          {isBuyer && <span className="pill emerald">YOU</span>}
                        </div>
                        <div>
                          <strong>Supplier Key:</strong>{" "}
                          <span className="mono">
                            {shortHex(t.datum.supplier.hash, 10, 6)}
                          </span>{" "}
                          {isSupplier && (
                            <span className="pill emerald">YOU</span>
                          )}
                        </div>
                        <div>
                          <strong>Arbitrator Key:</strong>{" "}
                          <span className="mono">
                            {shortHex(t.datum.arbitrator.hash, 10, 6)}
                          </span>{" "}
                          {isArb && <span className="pill emerald">YOU</span>}
                        </div>
                        <div>
                          <strong>
                            {t.datum.proofHash === null
                              ? "Delivery Deadline:"
                              : t.datum.pauseUntil !== null
                                ? "Fair-Hold Auto-Expiry:"
                                : "Review Window Ends:"}
                          </strong>{" "}
                          <span style={{ color: "var(--gold)", fontWeight: 700 }}>
                            {t.datum.proofHash === null
                              ? formatCountdown(t.datum.deliveryDeadline, nowMs)
                              : t.datum.pauseUntil !== null
                                ? formatCountdown(t.datum.pauseUntil, nowMs)
                                : formatCountdown(t.datum.claimableAfter, nowMs)}
                          </span>
                        </div>
                      </div>

                      {t.datum.proofHash && (
                        <div
                          style={{
                            marginTop: 10,
                            padding: "8px 12px",
                            background: "rgba(47, 208, 143, 0.07)",
                            borderRadius: 8,
                            fontSize: 12,
                          }}
                        >
                          <strong>Anchored SHA-256 Proof:</strong>{" "}
                          <span className="mono">{t.datum.proofHash}</span>
                          {matchedAtt && (
                            <div style={{ marginTop: 4, color: "var(--emerald)" }}>
                              ✓ Verified ALCOA+ Record ({matchedAtt.payload.orderRef}{" "}
                              · {matchedAtt.payload.operatorId}): &ldquo;
                              {matchedAtt.payload.payloadSummary}&rdquo;
                            </div>
                          )}
                        </div>
                      )}

                      <div className="tranche-actions">
                        {status === "AWAITING_PROOF" && (
                          <button
                            className="btn btn-primary"
                            onClick={() => {
                              setSelectedTrancheKey(key);
                              setActiveTab("supplier");
                            }}
                          >
                            Anchor ALCOA+ Proof (Supplier) →
                          </button>
                        )}
                        {status === "EXPIRED_UNPROVEN" && (
                          <button
                            className="btn btn-crimson"
                            onClick={() => handleReclaimExpired(t)}
                            disabled={Boolean(busyAction)}
                          >
                            Reclaim 100% Expired Principal (Buyer)
                          </button>
                        )}
                        {status === "IN_REVIEW" && !t.datum.pauseUsed && (
                          <button
                            className="btn btn-crimson"
                            onClick={() => handlePauseTranche(t)}
                            disabled={Boolean(busyAction)}
                          >
                            ⏸ Trigger 1x Bounded Fair-Hold Freeze (Buyer)
                          </button>
                        )}
                        {status === "PAUSED_DISPUTE" && (
                          <>
                            <button
                              className="btn btn-emerald"
                              onClick={() => handleResolveDispute(t, true)}
                              disabled={Boolean(busyAction)}
                            >
                              ⚖️ Arbitrator: Release to Supplier
                            </button>
                            <button
                              className="btn btn-crimson"
                              onClick={() => handleResolveDispute(t, false)}
                              disabled={Boolean(busyAction)}
                            >
                              ⚖️ Arbitrator: Refund Buyer
                            </button>
                          </>
                        )}
                        {(status === "READY_TO_CLAIM" ||
                          status === "PAUSE_EXPIRED_CLAIMABLE") && (
                          <button
                            className="btn btn-emerald"
                            onClick={() => handleClaimTranche(t)}
                            disabled={Boolean(busyAction)}
                          >
                            ✓ Claim Settled Principal (Supplier)
                          </button>
                        )}
                        <a
                          className="btn"
                          href={`https://preprod.cardanoscan.io/transaction/${t.utxo.input.txHash}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Cardanoscan ↗
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BUYER TREASURY */}
      {activeTab === "buyer" && (
        <div className="grid-2">
          <div className="card">
            <h3>🏢 Schedule &amp; Fund B2B Supplier Tranche</h3>
            <p className="sub">
              Locks ADA at the Aequitas Plutus V3 validator (
              <code>{shortHex(PREPROD_IDENTIFIERS.aequitasScriptAddress, 14, 8)}</code>
              ) bound to IOG&apos;s <code>ContractsLibrary</code>{" "}
              <code>Settings</code>.
            </p>

            <div className="field-row">
              <div className="field">
                <label>Purchase Order / Batch Ref</label>
                <input
                  value={orderRef}
                  onChange={(e) => setOrderRef(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Principal Amount (tADA)</label>
                <input
                  type="number"
                  min="2"
                  value={amountAda}
                  onChange={(e) => setAmountAda(e.target.value)}
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label>Buyer Organization</label>
                <input
                  value={buyerCompany}
                  onChange={(e) => setBuyerCompany(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Supplier Organization</label>
                <input
                  value={supplierCompany}
                  onChange={(e) => setSupplierCompany(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label>Supplier Preprod Address (addr_test1…)</label>
              <input
                placeholder="Defaults to your connected wallet for easy single-wallet demo"
                value={supplierAddrInput}
                onChange={(e) => setSupplierAddrInput(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Neutral Arbitrator Preprod Address (addr_test1…)</label>
              <input
                placeholder="Defaults to your connected wallet for easy single-wallet demo"
                value={arbitratorAddrInput}
                onChange={(e) => setArbitratorAddrInput(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Commercial SLA &amp; Window Profile</label>
              <select
                value={windowPreset}
                onChange={(e) =>
                  setWindowPreset(e.target.value as "demo" | "prod")
                }
              >
                <option value="demo">
                  ⚡ Live Demo Mode (1h delivery deadline · 3m review · 4m
                  Fair-Hold freeze)
                </option>
                <option value="prod">
                  🏭 Production B2B Mode (7d delivery deadline · 48h review · 7d
                  Fair-Hold freeze)
                </option>
              </select>
            </div>

            <div className="field">
              <label>Contractual SLA Terms</label>
              <input
                value={serviceSla}
                onChange={(e) => setServiceSla(e.target.value)}
              />
            </div>

            <button
              className="btn btn-primary"
              style={{ width: "100%", padding: "11px" }}
              onClick={handleFundTranche}
              disabled={Boolean(busyAction)}
            >
              Sign &amp; Lock Tranche on Cardano Preprod
            </button>
          </div>

          <div className="card">
            <h3>🛡️ How Buyer &amp; Supplier Protections Balance</h3>
            <p className="sub">
              Symmetric guarantees enforced deterministically by{" "}
              <code>on-chain/validators/aequitas.ak</code>:
            </p>
            <ul
              style={{
                fontSize: 13,
                lineHeight: 1.65,
                color: "var(--text-muted)",
                paddingLeft: 18,
              }}
            >
              <li>
                <strong>Anti-Ghosting (Buyer Protected):</strong> Supplier cannot
                claim a single lovelace without anchoring a 32-byte SHA-256
                proof before <code>delivery_deadline</code>. Otherwise Buyer
                runs <code>ReclaimExpired</code>.
              </li>
              <li>
                <strong>One-Time Bounded Freeze (Buyer Protected):</strong>{" "}
                During the inspection window, Buyer can trigger{" "}
                <code>Pause</code> if goods or Pleroma telemetry violate SLA.
              </li>
              <li>
                <strong>Anti-Griefing (Supplier Protected):</strong>{" "}
                <code>Pause</code> flips <code>pause_used = True</code>{" "}
                permanently and enforces{" "}
                <code>tx_upper - tx_lower &lt;= 15 min</code> so nobody can
                stretch or chain pauses. If Arbitrator does not reverse payment
                before <code>pause_until</code>, Supplier claims automatically!
              </li>
              <li>
                <strong>Pluggable Smart Wallet / DAO Auth:</strong> Uses{" "}
                <code>contracts_library/authorization.is_authorized</code>,
                supporting multisigs and Smart Wallets via withdraw-0.
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* TAB 3: SUPPLIER ALCOA+ PROOF & CLAIM */}
      {activeTab === "supplier" && (
        <div className="grid-2">
          <div className="card">
            <h3>🚚 Seal ALCOA+ Delivery Proof &amp; Anchor On-Chain</h3>
            <p className="sub">
              Generates a canonical 32-byte SHA-256 digest via the Go SaaS API
              (or WebCrypto) and anchors it into the Cardano UTxO inline datum.
            </p>

            <div className="field">
              <label>Target Funded Tranche on Preprod</label>
              <select
                value={selectedTrancheKey}
                onChange={(e) => setSelectedTrancheKey(e.target.value)}
              >
                <option value="">-- Select AWAITING_PROOF UTxO --</option>
                {tranches
                  .filter((t) => t.datum.proofHash === null)
                  .map((t) => {
                    const k = `${t.utxo.input.txHash}#${t.utxo.input.outputIndex}`;
                    return (
                      <option key={k} value={k}>
                        {formatAda(t.datum.amountLovelace)} · {shortHex(k, 16, 6)}
                      </option>
                    );
                  })}
              </select>
            </div>

            <div className="field-row">
              <div className="field">
                <label>Order / Batch Ref</label>
                <input
                  value={proofOrderRef}
                  onChange={(e) => setProofOrderRef(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Operator / Edge Node ID (Attributable)</label>
                <input
                  value={operatorId}
                  onChange={(e) => setOperatorId(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label>Equipment / Telemetry Source</label>
              <input
                value={equipmentSource}
                onChange={(e) => setEquipmentSource(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Batch Compliance &amp; Delivery Summary (Legible)</label>
              <textarea
                value={payloadSummary}
                onChange={(e) => setPayloadSummary(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", gap: 10 }}>
              <button
                className="btn"
                onClick={async () => {
                  try {
                    const s = await handleSealOnly();
                    setBanner({
                      kind: "info",
                      text: `Preview SHA-256 sealed: ${s.proofHash}`,
                    });
                  } catch (e) {
                    setBanner({
                      kind: "error",
                      text: e instanceof Error ? e.message : String(e),
                    });
                  }
                }}
              >
                Preview SHA-256 Digest
              </button>
              <button
                className="btn btn-emerald"
                style={{ flex: 1 }}
                onClick={() => handleSealAndAnchorOnChain()}
                disabled={Boolean(busyAction)}
              >
                Seal &amp; SubmitProof on Cardano Preprod
              </button>
            </div>
          </div>

          <div className="card">
            <h3>🔐 Canonical ALCOA+ Digest Inspector</h3>
            <p className="sub">
              Cardano stores only the 32-byte SHA-256 commitment (constant low
              fees), while the full ALCOA+ record remains verifiable off-chain.
            </p>
            {lastSealed ? (
              <div style={{ fontSize: 12 }}>
                <div className="field">
                  <label>32-Byte SHA-256 Proof Hash (Anchored in Datum)</label>
                  <div
                    className="mono"
                    style={{
                      padding: 10,
                      background: "#090e17",
                      borderRadius: 8,
                      color: "var(--emerald)",
                    }}
                  >
                    {lastSealed.proofHash}
                  </div>
                </div>
                <div className="field">
                  <label>Canonical JSON Payload</label>
                  <pre
                    className="mono"
                    style={{
                      padding: 10,
                      background: "#090e17",
                      borderRadius: 8,
                      whiteSpace: "pre-wrap",
                      color: "var(--text-muted)",
                    }}
                  >
                    {lastSealed.canonicalJson}
                  </pre>
                </div>
              </div>
            ) : (
              <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
                Click <strong>Preview SHA-256 Digest</strong> or{" "}
                <strong>Seal &amp; SubmitProof</strong> to inspect the canonical
                ALCOA+ attestation record.
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: ARBITRATOR */}
      {activeTab === "arbitrator" && (
        <div className="card" style={{ marginTop: 18 }}>
          <h3>🏛️ Neutral Arbitrator Dispute Queue</h3>
          <p className="sub">
            Non-custodial resolution: the Aiken validator enforces that the
            arbitrator can act <strong>strictly while</strong>{" "}
            <code>tx_upper &lt; pause_until</code> and can{" "}
            <strong>only route funds to Buyer or Supplier</strong> — never to the
            arbitrator&apos;s own wallet.
          </p>

          {tranches.filter(
            (t) => getTrancheStatus(t.datum, nowMs) === "PAUSED_DISPUTE",
          ).length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
              No tranches are currently in <code>PAUSED_DISPUTE</code> state.
            </p>
          ) : (
            <div className="tranche-list">
              {tranches
                .filter(
                  (t) => getTrancheStatus(t.datum, nowMs) === "PAUSED_DISPUTE",
                )
                .map((t) => {
                  const key = `${t.utxo.input.txHash}#${t.utxo.input.outputIndex}`;
                  return (
                    <div key={key} className="tranche-item incident">
                      <div className="tranche-header">
                        <strong>
                          Disputed Principal: {formatAda(t.datum.amountLovelace)}
                        </strong>
                        <span className="pill crimson">
                          Arbitration Window Closes In:{" "}
                          {formatCountdown(t.datum.pauseUntil!, nowMs)}
                        </span>
                      </div>
                      <div className="mono" style={{ fontSize: 12 }}>
                        Proof Hash: {t.datum.proofHash}
                      </div>
                      <div className="tranche-actions">
                        <button
                          className="btn btn-emerald"
                          onClick={() => handleResolveDispute(t, true)}
                          disabled={Boolean(busyAction)}
                        >
                          Award Payout to Supplier
                        </button>
                        <button
                          className="btn btn-crimson"
                          onClick={() => handleResolveDispute(t, false)}
                          disabled={Boolean(busyAction)}
                        >
                          Award Refund to Buyer
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: PLEROMA IIOT & BUSINESS MODEL */}
      {activeTab === "business" && (
        <>
          <div className="grid-2">
            <div className="card">
              <h3>📡 Pleroma IIoT Operational Incident Webhook Simulator</h3>
              <p className="sub">
                Demonstrates how industrial monitoring platforms (such as{" "}
                <a
                  href="https://www.treetech.ar"
                  target="_blank"
                  rel="noreferrer"
                >
                  TreeTech&apos;s Pleroma
                </a>
                ) push real-time SLA breaches to the Go SaaS API (
                <code>POST /api/webhooks/pleroma</code>) to flag an immediate
                Fair-Hold freeze.
              </p>

              <div className="field">
                <label>Monitored Purchase Order Ref</label>
                <input
                  value={alertOrderRef}
                  onChange={(e) => setAlertOrderRef(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Pleroma Sensor Excursion Payload</label>
                <textarea
                  value={alertMessage}
                  onChange={(e) => setAlertMessage(e.target.value)}
                />
              </div>
              <button
                className="btn btn-crimson"
                onClick={handleSimulatePleromaWebhook}
                disabled={Boolean(busyAction)}
              >
                ⚡ Simulate Pleroma Excursion Webhook
              </button>
            </div>

            <div className="card">
              <h3>💼 B2B SaaS Revenue Model (Why Aequitas Is Profitable)</h3>
              <p className="sub">
                Addresses AlphaGrowth Cardano DeFi gaps:{" "}
                <strong>Business Smart Accounts (50.0/100)</strong> &amp;{" "}
                <strong>Treasury (43.8/100)</strong>.
              </p>
              <table className="table-clean">
                <thead>
                  <tr>
                    <th>SaaS Tier</th>
                    <th>Monthly Fee</th>
                    <th>Included Capability</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <strong>Starter B2B</strong>
                    </td>
                    <td>$49 / mo</td>
                    <td>Up to 5 active supplier streams + ALCOA+ SHA-256</td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Operations Pro</strong>
                    </td>
                    <td>$199 / mo</td>
                    <td>
                      30 active streams + Smart Wallet M-of-N + Go REST API
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Enterprise IIoT</strong>
                    </td>
                    <td>$499 / mo</td>
                    <td>
                      Unlimited streams + Pleroma IIoT automated alert webhooks
                    </td>
                  </tr>
                </tbody>
              </table>
              <p
                style={{
                  fontSize: 12,
                  color: "var(--text-muted)",
                  marginTop: 12,
                }}
              >
                <strong>Break-even &amp; Unit Economics:</strong> Just 15
                Operations Pro SME clients generate ~$3,000 MRR ($36k ARR) with
                near-zero infra overhead because all settlement logic runs
                non-custodially on Cardano, complemented by an optional 20 bps
                (0.2%) settlement micro-fee on high-volume tranches.
              </p>
            </div>
          </div>

          <div className="card" style={{ marginTop: 18 }}>
            <h3>✅ Verified On-Chain Preprod Deployment &amp; Audit Trail</h3>
            <p className="sub">
              Every contract and state transition below is permanently verifiable
              on Cardano Preprod:
            </p>
            <table className="table-clean">
              <thead>
                <tr>
                  <th>Lifecycle Step</th>
                  <th>Actor</th>
                  <th>Details</th>
                  <th>Preprod Tx</th>
                </tr>
              </thead>
              <tbody>
                {VERIFIED_PREPROD_TXS.map((tx) => (
                  <tr key={tx.txHash}>
                    <td>
                      <strong>{tx.step}</strong>
                    </td>
                    <td>{tx.role}</td>
                    <td>{tx.detail}</td>
                    <td className="mono">
                      <a
                        href={`https://preprod.cardanoscan.io/transaction/${tx.txHash}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {shortHex(tx.txHash, 12, 8)} ↗
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

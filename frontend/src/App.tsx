import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BlockfrostProvider,
  BrowserWallet,
  type BuiltTx,
  KoiosProvider,
  type TxWallet,
  type UTxO,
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
} from "aequitas-off-chain";

import { COPY, getStatusBadge, type Lang } from "./i18n";
import {
  PREPROD_IDENTIFIERS,
  PREPROD_SETTINGS_DEPLOYMENT,
  VERIFIED_PREPROD_TXS,
} from "./preprodDeployment";
import { WorkspacePreview } from "./WorkspacePreview";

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

/** Minimalist geometric Balance Scale + Circuit Nodes vector mark inspired by the Aequitas emblem. */
function AequitasLogoMark({ size = 38 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M32 7L36 13L32 19L28 13L32 7Z"
        stroke="#D8B365"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M32 19V52"
        stroke="#D8B365"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M21 55H43M25 52H39"
        stroke="#D8B365"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M14 21L26 17.5L32 21L38 17.5L50 21"
        stroke="#D8B365"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14 21L8 37H20L14 21Z"
        stroke="#D8B365"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M7 37C8.5 40.5 19.5 40.5 21 37H7Z"
        stroke="#D8B365"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M50 21L44 37H56L50 21Z"
        stroke="#D8B365"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M43 37C44.5 40.5 55.5 40.5 57 37H43Z"
        stroke="#D8B365"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M22 30L32 38L42 30M14 41V46H26M50 41V46H38"
        stroke="#38BDF8"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="14" cy="21" r="2.2" fill="#38BDF8" />
      <circle cx="50" cy="21" r="2.2" fill="#38BDF8" />
      <circle cx="32" cy="38" r="2.6" fill="#38BDF8" />
    </svg>
  );
}

function getKoiosBaseUrl(): string {
  if (typeof window !== "undefined" && window.location.origin.startsWith("http")) {
    return `${window.location.origin}/api/koios`;
  }
  return "https://preprod.koios.rest/api/v1";
}

async function fetchKoiosAddressUtxosResilient(
  kp: KoiosProvider,
  address: string,
  asset: string | undefined,
  apiKey: string,
): Promise<UTxO[]> {
  const url = `${getKoiosBaseUrl()}/address_info`;
  const body = JSON.stringify({ _addresses: [address] });

  const attemptFetch = async (useAuth: boolean): Promise<Response> => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (useAuth && apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    return fetch(url, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(10000),
    });
  };

  let res: Response;
  try {
    res = await attemptFetch(Boolean(apiKey));
    // If a Mainnet-issued or expired JWT triggers 401/403 on Preprod, retry public tier
    if ((res.status === 401 || res.status === 403) && apiKey) {
      res = await attemptFetch(false);
    }
    // If Koios burst rate-limiter (429) or gateway (502/503) triggers, back off 1.2s and retry
    if (res.status === 429 || res.status >= 500) {
      await new Promise((r) => setTimeout(r, 1200));
      res = await attemptFetch(false);
    }
  } catch {
    // Network/CORS preflight fallback without custom Authorization header
    await new Promise((r) => setTimeout(r, 600));
    res = await attemptFetch(false);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Koios Preprod HTTP ${res.status}${errText ? `: ${errText.slice(0, 140)}` : ""}`,
    );
  }

  const data = (await res.json()) as Array<{ utxo_set?: unknown[] }>;
  const mapper = kp as unknown as {
    toUTxO: (raw: unknown, addr: string) => UTxO;
  };
  const utxos = (data ?? [])
    .flatMap((info) => info.utxo_set ?? [])
    .map((u) => mapper.toUTxO(u, address));

  return asset !== undefined
    ? utxos.filter((u) => u.output.amount.some((a) => a.unit === asset))
    : utxos;
}

function buildProvider(kind: ProviderKind, apiKey: string): AequitasProvider {
  const trimmed = apiKey.trim();
  if (kind === "blockfrost") {
    if (!trimmed) {
      throw new Error(
        "Blockfrost selected: supply VITE_BLOCKFROST_API_KEY in .env or enter a Preprod Blockfrost key under Provider Settings.",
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
  const koiosBase = getKoiosBaseUrl();
  const kp = trimmed
    ? new KoiosProvider("preprod", trimmed)
    : new KoiosProvider("preprod");

  // Route internal Axios requests through the same-origin proxy (/api/koios)
  // while keeping `_network = "preprod"` intact for MeshJS network checks.
  const internalAxios = (
    kp as unknown as {
      _axiosInstance?: {
        defaults: {
          baseURL?: string;
          timeout?: number;
          headers?: Record<string, unknown>;
        };
        interceptors?: {
          response: {
            use: (
              onFulfilled: (v: unknown) => unknown,
              onRejected: (err: unknown) => Promise<unknown>,
            ) => void;
          };
        };
        request: (cfg: Record<string, unknown>) => Promise<unknown>;
      };
    }
  )._axiosInstance;

  if (internalAxios) {
    internalAxios.defaults.baseURL = koiosBase;
    internalAxios.defaults.timeout = 12000;
    if (!trimmed && internalAxios.defaults.headers) {
      delete (internalAxios.defaults.headers as Record<string, unknown>)
        .Authorization;
      const common = (
        internalAxios.defaults.headers as { common?: Record<string, unknown> }
      ).common;
      if (common) delete common.Authorization;
    }
    internalAxios.interceptors?.response.use(
      (v) => v,
      async (err: unknown) => {
        const cfg = (err as { config?: Record<string, unknown> })?.config;
        if (cfg && !cfg._retriedPublic) {
          cfg._retriedPublic = true;
          const cleanHeaders = {
            ...((cfg.headers as Record<string, unknown>) ?? {}),
          };
          delete cleanHeaders.Authorization;
          delete cleanHeaders.authorization;
          if (internalAxios.defaults.headers) {
            delete (
              internalAxios.defaults.headers as Record<string, unknown>
            ).Authorization;
            const common = (
              internalAxios.defaults.headers as {
                common?: Record<string, unknown>;
              }
            ).common;
            if (common) delete common.Authorization;
          }
          cfg.headers = cleanHeaders;
          return internalAxios.request(cfg);
        }
        throw err;
      },
    );
  }

  // Fast 1-request chain tip reader via same-origin proxy
  kp.fetchLatestBlock = async () => {
    const res = await fetch(`${koiosBase}/tip`, {
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      throw new Error(`Koios tip HTTP ${res.status}`);
    }
    const rows = (await res.json()) as Array<{
      hash: string;
      epoch_no: number;
      abs_slot: number;
      epoch_slot: number;
      block_no?: number;
      block_time: number;
    }>;
    const tip = rows[0];
    if (!tip) throw new Error("Koios returned empty tip");
    return {
      time: Number(tip.block_time),
      hash: tip.hash,
      slot: String(tip.abs_slot),
      epoch: tip.epoch_no,
      epochSlot: String(tip.epoch_slot),
      height: tip.block_no,
      confirmations: 1,
      fees: "0",
      nextBlock: "",
      operationalCertificate: "",
      output: "0",
      previousBlock: "",
      size: 0,
      slotLeader: "",
      txCount: 0,
      VRFKey: "",
    };
  };

  // Override MeshJS KoiosProvider.fetchAddressUTxOs which silently catches 429/CORS errors and returns `[]`
  kp.fetchAddressUTxOs = (address: string, asset?: string) =>
    fetchKoiosAddressUtxosResilient(kp, address, asset, trimmed);

  return kp;
}

function hexToExactBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim().replace(/^0x/i, "");
  const buf = new ArrayBuffer(clean.length / 2);
  const out = new Uint8Array(buf);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function formatTxError(err: unknown): string {
  if (!err) return "Unknown error";
  const parts: string[] = [];
  const visit = (e: unknown, depth = 0) => {
    if (!e || depth > 3) return;
    if (typeof e === "string") {
      if (!parts.includes(e)) parts.push(e);
      return;
    }
    if (typeof e === "object") {
      const obj = e as Record<string, unknown>;
      if (typeof obj.info === "string" && !parts.includes(obj.info)) {
        parts.push(obj.info);
      }
      if (typeof obj.message === "string" && !parts.includes(obj.message)) {
        parts.push(obj.message);
      }
      if (obj.body !== undefined) {
        const bodyStr =
          typeof obj.body === "string" ? obj.body : JSON.stringify(obj.body);
        if (bodyStr && bodyStr !== "{}" && !parts.includes(bodyStr)) {
          parts.push(bodyStr);
        }
      }
      if (obj.data !== undefined) {
        const dataStr =
          typeof obj.data === "string" ? obj.data : JSON.stringify(obj.data);
        if (dataStr && dataStr !== "{}" && !parts.includes(dataStr)) {
          parts.push(dataStr);
        }
      }
      if (obj.cause !== undefined) {
        visit(obj.cause, depth + 1);
      }
    }
  };
  visit(err);
  return parts.length > 0 ? parts.join(" — Cause: ") : String(err);
}

/**
 * Wraps a CIP-30 BrowserWallet (Lace / Eternl) so UTxO selection and collateral
 * read fresh on-chain state from the configured provider (preventing stale UTxO
 * BadInputsUTxO errors when a browser extension cache lags behind Preprod).
 */
function createLiveBrowserTxWallet(
  bw: BrowserWallet,
  provider: AequitasProvider,
): TxWallet {
  const fetchLiveUtxos = async (): Promise<UTxO[]> => {
    try {
      const changeAddr = await bw.getChangeAddress();
      let usedAddrs: string[] = [];
      try {
        usedAddrs = await bw.getUsedAddresses();
      } catch {
        // ignore if wallet only exposes changeAddress
      }
      const uniqueAddrs = Array.from(
        new Set([changeAddr, ...usedAddrs].filter(Boolean)),
      );
      const seen = new Map<string, UTxO>();
      for (const addr of uniqueAddrs) {
        const list = await provider.fetchAddressUTxOs(addr);
        for (const u of list) {
          seen.set(`${u.input.txHash}#${u.input.outputIndex}`, u);
        }
      }
      if (seen.size > 0) {
        return Array.from(seen.values());
      }
    } catch {
      // Fallback to wallet's own CIP-30 UTxO cache
    }
    return bw.getUtxos();
  };

  return {
    getChangeAddress: () => bw.getChangeAddress(),
    getUsedAddresses: () => bw.getUsedAddresses(),
    getUnusedAddresses: () => bw.getUnusedAddresses(),
    getRewardAddresses: () => bw.getRewardAddresses(),
    getNetworkId: () => bw.getNetworkId(),
    getUtxos: fetchLiveUtxos,
    getCollateral: async () => {
      const live = await fetchLiveUtxos();
      return live.filter(
        (u) =>
          u.output.amount.length === 1 &&
          u.output.amount[0]?.unit === "lovelace" &&
          BigInt(u.output.amount[0].quantity) >= 5_000_000n,
      );
    },
    signTx: (
      unsignedTx: string,
      partialSign?: boolean,
      returnFullTx?: boolean,
    ) => bw.signTx(unsignedTx, partialSign, returnFullTx),
    submitTx: (tx: string) => bw.submitTx(tx),
  } as unknown as TxWallet;
}

async function submitCborViaProviderFetch(
  signedHex: string,
  kind: ProviderKind,
  key: string,
): Promise<string> {
  const trimmed = key.trim();
  const cborBlob = new Blob([hexToExactBytes(signedHex)], {
    type: "application/cbor",
  });

  let url = `${getKoiosBaseUrl()}/submittx`;
  const headers: Record<string, string> = {
    "Content-Type": "application/cbor",
  };

  if (kind === "blockfrost") {
    url = trimmed.startsWith("http")
      ? `${trimmed.replace(/\/$/, "")}/tx/submit`
      : "https://cardano-preprod.blockfrost.io/api/v0/tx/submit";
    if (!trimmed.startsWith("http") && trimmed) {
      headers.project_id = trimmed;
    }
  } else if (kind === "demeter") {
    url = `https://${trimmed}.cardano-preprod.blockfrost-m1.dmtr.host/api/v0/tx/submit`;
  } else if (trimmed) {
    headers.Authorization = `Bearer ${trimmed}`;
  }

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: cborBlob,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Provider submit HTTP ${res.status}: ${text}`);
  }
  return text.replace(/^"|"$/g, "").trim();
}

function shortHex(val: string, head = 10, tail = 8): string {
  if (val.length <= head + tail + 3) return val;
  return `${val.slice(0, head)}…${val.slice(-tail)}`;
}

function getActualUtxoLovelace(tr: AequitasTranche): bigint {
  const raw = tr.utxo.output.amount.find((a) => a.unit === "lovelace")?.quantity;
  return raw ? BigInt(raw) : 0n;
}

function formatAda(lovelace: bigint): string {
  const whole = Number(lovelace) / 1_000_000;
  return `${whole.toLocaleString(undefined, { maximumFractionDigits: 2 })} tADA`;
}

function formatUsdFromLovelace(
  lovelace: bigint,
  adaUsd: number | null,
): string {
  if (adaUsd === null) return "—";
  const usd = (Number(lovelace) / 1_000_000) * adaUsd;
  return `≈ $${usd.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} USD`;
}

function formatCountdown(
  targetMs: number,
  nowMs: number,
  elapsedText: string,
): string {
  const diff = targetMs - nowMs;
  if (diff <= 0) return elapsedText;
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
    schema: "aequitas.evidence.v1",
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

export function App() {
  const [lang, setLang] = useState<Lang>(() => {
    try {
      return localStorage.getItem("aequitas_lang") === "es" ? "es" : "en";
    } catch {
      return "en";
    }
  });
  const t = COPY[lang];

  const switchLang = (next: Lang) => {
    setLang(next);
    try {
      localStorage.setItem("aequitas_lang", next);
    } catch {
      // ignore storage errors
    }
  };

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
  const [walletLovelace, setWalletLovelace] = useState<bigint>(0n);
  const [walletAda, setWalletAda] = useState<string>("");
  const [walletKeyHash, setWalletKeyHash] = useState<string>("");
  const [adaUsd, setAdaUsd] = useState<number | null>(null);

  // Chain & SaaS state
  const [settingsPaused, setSettingsPaused] = useState<boolean | null>(null);
  const [tranches, setTranches] = useState<AequitasTranche[]>([]);
  const [loadingChain, setLoadingChain] = useState(false);
  const [goOnline, setGoOnline] = useState<boolean>(false);
  const [orders, setOrders] = useState<CommercialOrder[]>([]);
  const [attestations, setAttestations] = useState<
    Record<string, AttestationRecord>
  >({});

  // Live clock + chain tip offset (prevents premature Claim/Reclaim clicks)
  const [nowMs, setNowMs] = useState<number>(Date.now());
  const [chainClockOffsetMs, setChainClockOffsetMs] = useState<number>(0);

  // Buyer local PDF verification results per tranche UTxO key
  const [verifyResults, setVerifyResults] = useState<
    Record<
      string,
      { fileName: string; computedHash: string; matches: boolean }
    >
  >({});

  // Feedback notice
  const [busyAction, setBusyAction] = useState<string>("");
  const [banner, setBanner] = useState<{
    kind: "info" | "success" | "error";
    text: string;
    txHash?: string;
  } | null>(null);

  // Buyer Fund Form state
  const [orderRef, setOrderRef] = useState("PO-2026-002");
  const [buyerCompany, setBuyerCompany] = useState("Austral Manufacturing S.A.");
  const [supplierCompany, setSupplierCompany] = useState(
    "Precision Components SRL",
  );
  const [serviceSla, setServiceSla] = useState(
    "Signed Delivery Receipt + Factory QA Tolerance Report (SHA-256)",
  );
  const [amountAda, setAmountAda] = useState("15");
  const [supplierAddrInput, setSupplierAddrInput] = useState("");
  const [arbitratorAddrInput, setArbitratorAddrInput] = useState("");
  const [windowPreset, setWindowPreset] = useState<"demo" | "prod">("demo");

  // Supplier Proof Form state
  const [selectedTrancheKey, setSelectedTrancheKey] = useState<string>("");
  const [proofOrderRef, setProofOrderRef] = useState("PO-2026-002");
  const [operatorId, setOperatorId] = useState("QA-SIGNATORY-04");
  const [equipmentSource, setEquipmentSource] = useState(
    "Commercial Delivery Note & QA Certificate PDF",
  );
  const [payloadSummary, setPayloadSummary] = useState(
    "Remito #2026-002 signed on reception; 120/120 units passed dimensional QA inspection.",
  );
  const [attachedFileInfo, setAttachedFileInfo] = useState<{
    name: string;
    sizeBytes: number;
    sha256: string;
  } | null>(null);
  const [lastSealed, setLastSealed] = useState<AttestationRecord | null>(null);

  // External Webhook Simulator state
  const [alertOrderRef, setAlertOrderRef] = useState("PO-2026-002");
  const [alertMessage, setAlertMessage] = useState(
    "QA / Monitoring Webhook: Post-delivery inspection flagged tolerance deviation on Lot #04 — hold recommended.",
  );

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch(
          "https://api.coingecko.com/api/v3/simple/price?ids=cardano&vs_currencies=usd",
          { signal: AbortSignal.timeout(4000) },
        );
        if (res.ok) {
          const data = (await res.json()) as { cardano?: { usd?: number } };
          if (typeof data.cardano?.usd === "number" && data.cardano.usd > 0) {
            setAdaUsd(data.cardano.usd);
          }
        }
      } catch {
        // Keep $0.75 fallback reference rate if offline or rate-limited
      }
    })();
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
    // Skip probing local Go API when hosted on a public HTTPS domain (e.g., Cloudflare Pages)
    if (
      typeof window !== "undefined" &&
      __AEQUITAS_API_BASE__.includes("localhost") &&
      window.location.hostname !== "localhost" &&
      window.location.hostname !== "127.0.0.1"
    ) {
      setGoOnline(false);
      return;
    }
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
      const dummyWallet = undefined as unknown as TxWallet;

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

      // Sync chain tip clock offset so UI countdowns match Preprod slots
      try {
        const tipMs = await chainTime(provider);
        setChainClockOffsetMs(tipMs - Date.now());
      } catch {
        // Keep last known offset
      }

      const rawLive = await contract.listTranches();
      // Filter out spoofed / underfunded UTxOs where actual locked lovelace < datum.amountLovelace
      const live = rawLive.filter(
        (tr) =>
          tr.datum.amountLovelace > 0n &&
          getActualUtxoLovelace(tr) >= tr.datum.amountLovelace,
      );
      setTranches(live);
      if (live.length > 0) {
        const firstKey = `${live[0]!.utxo.input.txHash}#${live[0]!.utxo.input.outputIndex}`;
        setSelectedTrancheKey((prev) => prev || firstKey);
      }
    } catch (err) {
      setBanner({
        kind: "error",
        text: formatTxError(err),
      });
    } finally {
      setLoadingChain(false);
    }
  }, [providerKind, providerKey, settingsRef]);

  useEffect(() => {
    void fetchGoSaaS();
    void refreshChain();
  }, [fetchGoSaaS, refreshChain]);

  const connectWallet = async () => {
    try {
      setBusyAction(
        lang === "es"
          ? "Conectando wallet CIP-30…"
          : "Connecting CIP-30 wallet…",
      );
      const bw = await BrowserWallet.enable(selectedWalletId);
      const netId = await bw.getNetworkId();
      if (netId !== 0) {
        setBanner({
          kind: "error",
          text:
            lang === "es"
              ? "Tu wallet está en Mainnet. Cambiá Lace / Eternl a la red Preprod Testnet y volvé a conectar."
              : "Connected wallet is on Mainnet. Please switch Lace / Eternl to Preprod Testnet and reconnect.",
        });
        setBusyAction("");
        return;
      }
      const addr = await bw.getChangeAddress();
      const lovelace = await bw.getLovelace();
      const cred = credentialFromAddress(addr);
      const lv = BigInt(lovelace);
      setWallet(bw);
      setWalletAddr(addr);
      setWalletKeyHash(cred.hash);
      setWalletLovelace(lv);
      setWalletAda(formatAda(lv));
      if (!supplierAddrInput) setSupplierAddrInput(addr);
      if (!arbitratorAddrInput) setArbitratorAddrInput(addr);
      setBanner({
        kind: "success",
        text:
          lang === "es"
            ? `Wallet conectada en Cardano Preprod (${shortHex(addr, 14, 8)}).`
            : `Wallet connected on Cardano Preprod (${shortHex(addr, 14, 8)}).`,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: `${lang === "es" ? "Error al conectar wallet" : "Wallet connection failed"}: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setBusyAction("");
    }
  };

  const requireConnectedContract = (): AequitasContract => {
    if (!wallet) {
      throw new Error(
        lang === "es"
          ? "Conectá tu wallet en Preprod (Lace / Eternl) arriba a la derecha antes de firmar una transacción."
          : "Connect your Preprod wallet (Lace / Eternl) in the top bar before submitting a transaction.",
      );
    }
    const provider = buildProvider(providerKind, providerKey);
    const liveWallet = createLiveBrowserTxWallet(wallet, provider);
    return new AequitasContract({
      provider,
      network: "preprod",
      wallet: liveWallet,
      settings: settingsRef,
    });
  };

  const signAndSubmitBuiltTx = async (built: BuiltTx): Promise<string> => {
    if (!wallet) {
      throw new Error("Wallet disconnected");
    }
    setBusyAction(
      lang === "es"
        ? "Esperando tu firma en Lace Wallet (revisá la ventana emergente de Lace)…"
        : "Waiting for signature in Lace Wallet (check your Lace popup window)…",
    );
    await built.sign();
    const signedHex = built.signedTx;
    if (!signedHex) {
      throw new Error(
        lang === "es"
          ? "La wallet no devolvió todas las firmas requeridas para la transacción."
          : "Wallet did not return all required signatures for this transaction.",
      );
    }

    setBusyAction(
      lang === "es"
        ? "Enviando transacción firmada a Cardano Preprod…"
        : "Submitting signed transaction to Cardano Preprod…",
    );

    // 1. Primary CIP-30 submission via the user's connected wallet node (Lace / Eternl).
    // 2. Automatic fallback to direct native binary CBOR fetch against Koios / Blockfrost.
    try {
      await wallet.submitTx(signedHex);
      return built.txHash;
    } catch (walletSubmitErr) {
      try {
        await submitCborViaProviderFetch(signedHex, providerKind, providerKey);
        return built.txHash;
      } catch (providerSubmitErr) {
        throw new Error(
          `Wallet submit: ${formatTxError(walletSubmitErr)} | Provider submit: ${formatTxError(providerSubmitErr)}`,
        );
      }
    }
  };

  const handleFundTranche = async () => {
    try {
      setBusyAction(
        lang === "es"
          ? "Construyendo y firmando tramo de pago en Preprod…"
          : "Constructing & signing payment tranche on Preprod…",
      );
      const contract = requireConnectedContract();
      const supAddr = (supplierAddrInput || walletAddr).trim();
      const arbAddr = (arbitratorAddrInput || walletAddr).trim();
      const lovelace = BigInt(Math.round(Number(amountAda) * 1_000_000));
      if (lovelace < 2_000_000n) {
        throw new Error(
          lang === "es"
            ? "El monto mínimo del tramo es 2 tADA."
            : "Minimum tranche principal is 2 tADA.",
        );
      }

      const provider = buildProvider(providerKind, providerKey);
      const chainNowMs = await chainTime(provider);

      const timing =
        windowPreset === "demo"
          ? {
              deliveryDeadline: chainNowMs + 3600_000,
              reviewWindowMs: 180_000,
              maxPauseDurationMs: 240_000,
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

      const txHash = await signAndSubmitBuiltTx(built);

      const newOrder: CommercialOrder = {
        orderRef,
        buyerCompany,
        supplierCompany,
        serviceSla,
        amountLovelace: lovelace.toString(),
        fundTxHash: txHash,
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
        text:
          lang === "es"
            ? `Tramo ${orderRef} (${amountAda} tADA) enviado a Preprod. Esperá ~20–30s a que confirme el bloque y tocá Actualizar Red.`
            : `Tranche ${orderRef} (${amountAda} tADA) submitted to Preprod. Allow ~20–30s for block confirmation, then click Refresh.`,
        txHash,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: formatTxError(err),
      });
    } finally {
      setBusyAction("");
    }
  };

  const handleLocalFileSelect = async (file: File | undefined) => {
    if (!file) return;
    const buf = await file.arrayBuffer();
    const hashBuf = await crypto.subtle.digest("SHA-256", buf);
    const sha256 = Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    setAttachedFileInfo({ name: file.name, sizeBytes: file.size, sha256 });
    setEquipmentSource(`Local File: ${file.name} (${Math.ceil(file.size / 1024)} KB)`);
    setPayloadSummary(
      `Attached file "${file.name}" (${file.size} bytes) · File SHA-256: ${sha256}`,
    );
  };

  const handleSealOnly = async (): Promise<AttestationRecord> => {
    if (goOnline) {
      try {
        const res = await fetch(`${__AEQUITAS_API_BASE__}/api/attestations/seal`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(3500),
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
          throw new Error(
            errBody.error || "Failed to compute canonical SHA-256 commitment",
          );
        }
        const sealed = (await res.json()) as AttestationRecord;
        setLastSealed(sealed);
        setAttestations((prev) => ({
          ...prev,
          [sealed.proofHash.toLowerCase()]: sealed,
        }));
        await fetchGoSaaS();
        return sealed;
      } catch (err) {
        // If validation error (400), rethrow; if local Go API timed out, fall back to browser WebCrypto
        if (err instanceof Error && !err.name.includes("Timeout") && !err.message.includes("fetch")) {
          throw err;
        }
      }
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
          (tr) =>
            `${tr.utxo.input.txHash}#${tr.utxo.input.outputIndex}` ===
            selectedTrancheKey,
        );
      if (!tranche) {
        throw new Error(
          lang === "es"
            ? "Seleccioná primero un tramo fondeado que esté esperando prueba de entrega."
            : "Select an active tranche awaiting delivery proof first.",
        );
      }

      setBusyAction(
        lang === "es"
          ? attachedFileInfo
            ? `Paso 1/3: Usando huella SHA-256 directa de ${attachedFileInfo.name}…`
            : "Paso 1/3: Calculando huella SHA-256 canónica de la entrega…"
          : attachedFileInfo
            ? `Step 1/3: Anchoring direct SHA-256 fingerprint of ${attachedFileInfo.name}…`
            : "Step 1/3: Computing canonical SHA-256 delivery digest…",
      );
      const sealed = await handleSealOnly();
      // When a file (e.g. signed PDF receipt) is attached, anchor the file's raw SHA-256
      // directly on-chain so the buyer can independently verify the exact PDF file offline.
      const onChainProofHash = attachedFileInfo
        ? attachedFileInfo.sha256
        : sealed.proofHash;

      setBusyAction(
        lang === "es"
          ? "Paso 2/3: Evaluando contrato Plutus V3 (SubmitProof) en Preprod…"
          : "Step 2/3: Evaluating Plutus V3 validator (SubmitProof) on Preprod…",
      );
      const contract = requireConnectedContract();
      const { built, nextDatum } = await contract.submitProof(
        tranche.utxo,
        onChainProofHash,
      );
      const txHash = await signAndSubmitBuiltTx(built);

      setBanner({
        kind: "success",
        text:
          lang === "es"
            ? `Hash SHA-256 (${shortHex(onChainProofHash, 10, 8)}) anclado en Preprod. El cobro se habilita a las ${new Date(nextDatum.claimableAfter).toLocaleTimeString()} salvo Freno Justo.`
            : `SHA-256 digest (${shortHex(onChainProofHash, 10, 8)}) anchored on Preprod. Settlement unlocks at ${new Date(nextDatum.claimableAfter).toLocaleTimeString()} unless placed on bounded hold.`,
        txHash,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: formatTxError(err),
      });
    } finally {
      setBusyAction("");
    }
  };

  const handlePauseTranche = async (tranche: AequitasTranche) => {
    try {
      setBusyAction(
        lang === "es"
          ? "Enviando Freno Justo único acotado a Preprod…"
          : "Submitting one-time bounded Fair-Hold to Preprod…",
      );
      const contract = requireConnectedContract();
      const { built, nextDatum } = await contract.pauseTranche(tranche.utxo);
      const txHash = await signAndSubmitBuiltTx(built);
      setBanner({
        kind: "success",
        text:
          lang === "es"
            ? `Freno Justo activado hasta las ${new Date(nextDatum.pauseUntil!).toLocaleTimeString()}. pause_used quedó en True (imposible volver a pausar).`
            : `Bounded hold activated until ${new Date(nextDatum.pauseUntil!).toLocaleTimeString()}. Single-use flag pause_used is now permanently locked on-chain.`,
        txHash,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: formatTxError(err),
      });
    } finally {
      setBusyAction("");
    }
  };

  const handleClaimTranche = async (tranche: AequitasTranche) => {
    try {
      setBusyAction(
        lang === "es"
          ? "Enviando Claim Plutus V3 del proveedor…"
          : "Submitting Plutus V3 Supplier Claim…",
      );
      const contract = requireConnectedContract();
      const built = await contract.claimTranche(tranche.utxo, {
        recipientAddress: walletAddr,
      });
      const txHash = await signAndSubmitBuiltTx(built);
      setBanner({
        kind: "success",
        text:
          lang === "es"
            ? `Pago liquidado (${formatAda(tranche.datum.amountLovelace)}) cobrado por el Proveedor.`
            : `Settlement principal (${formatAda(tranche.datum.amountLovelace)}) claimed by Supplier.`,
        txHash,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: formatTxError(err),
      });
    } finally {
      setBusyAction("");
    }
  };

  const handleReclaimExpired = async (tranche: AequitasTranche) => {
    try {
      setBusyAction(
        lang === "es"
          ? "Enviando ReclaimExpired del comprador…"
          : "Submitting Buyer ReclaimExpired transaction…",
      );
      const contract = requireConnectedContract();
      const built = await contract.reclaimExpired(tranche.utxo, {
        recipientAddress: walletAddr,
      });
      const txHash = await signAndSubmitBuiltTx(built);
      setBanner({
        kind: "success",
        text:
          lang === "es"
            ? `Capital vencido sin entrega (${formatAda(tranche.datum.amountLovelace)}) recuperado por el Comprador.`
            : `Unproven expired principal (${formatAda(tranche.datum.amountLovelace)}) returned to Buyer.`,
        txHash,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: formatTxError(err),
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
        lang === "es"
          ? `Enviando laudo del Árbitro (${releaseToSupplier ? "Liberar al Proveedor" : "Reembolsar al Comprador"})…`
          : `Submitting Arbitrator determination (${releaseToSupplier ? "Release to Supplier" : "Refund to Buyer"})…`,
      );
      const contract = requireConnectedContract();
      const built = await contract.resolveDispute(
        tranche.utxo,
        releaseToSupplier,
      );
      const txHash = await signAndSubmitBuiltTx(built);
      setBanner({
        kind: "success",
        text:
          lang === "es"
            ? `Disputa resuelta on-chain a favor del ${releaseToSupplier ? "Proveedor" : "Comprador"}.`
            : `Arbitration ruling settled on-chain in favor of ${releaseToSupplier ? "Supplier" : "Buyer"}.`,
        txHash,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: formatTxError(err),
      });
    } finally {
      setBusyAction("");
    }
  };

  const handleSimulatePleromaWebhook = async () => {
    try {
      setBusyAction(
        lang === "es"
          ? "Enviando alerta operativa Pleroma IIoT…"
          : "Dispatching Pleroma IIoT operational alert…",
      );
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
            incidentSource: "TreeTech-Pleroma-Edge-01",
            incidentAtIso: new Date().toISOString(),
            createdAtIso: new Date().toISOString(),
          },
          ...prev.filter((o) => o.orderRef !== alertOrderRef),
        ]);
      }
      setBanner({
        kind: "error",
        text:
          lang === "es"
            ? `Desvío operativo registrado en ${alertOrderRef}. Acción sugerida: activar Freno Justo acotado en Pagos Activos.`
            : `Operational excursion recorded on ${alertOrderRef}. Recommended governance action: activate bounded Fair-Hold review window.`,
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

  const handleVerifyDeliveredFile = async (
    trancheKey: string,
    expectedHash: string,
    file: File | undefined,
  ) => {
    if (!file) return;
    const buf = await file.arrayBuffer();
    const hashBuf = await crypto.subtle.digest("SHA-256", buf);
    const computedHash = Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    setVerifyResults((prev) => ({
      ...prev,
      [trancheKey]: {
        fileName: file.name,
        computedHash,
        matches: computedHash.toLowerCase() === expectedHash.toLowerCase(),
      },
    }));
  };

  // Chain-aligned clock with 30s safety margin so Claim/Reclaim buttons don't enable
  // before the Cardano Preprod node slot advances past the deadline.
  const effectiveChainNowMs = nowMs + chainClockOffsetMs - 30_000;

  // TVL computed strictly from actual on-chain UTxO lovelace (never untrusted datum claims)
  const totalLockedLovelace = tranches.reduce(
    (acc, tr) => acc + getActualUtxoLovelace(tr),
    0n,
  );
  const flaggedIncidents = orders.filter((o) => o.incidentFlagged);

  return (
    <div>
      {/* CORPORATE DEEP-NAVY TOP BAR */}
      <div className="topbar-wrap">
        <header className="topbar">
          <div className="brand">
            <AequitasLogoMark size={38} />
            <div className="brand-wordmark">
              <span className="brand-title">AEQUITAS</span>
              <span className="brand-subtitle">{t.brandSub}</span>
            </div>
            <div className="brand-divider" />
            <a
              href="https://www.treetech.ar"
              target="_blank"
              rel="noreferrer"
              className="treetech-pill"
              title="Engineered by TreeTech (treetech.ar)"
            >
              <img src="/treetech-logo.png" alt="TreeTech" />
              <span>TREETECH</span>
            </a>
          </div>

          <div className="topbar-controls">
            {/* EN | ES LANGUAGE SWITCH */}
            <div className="lang-switch" role="group" aria-label="Language">
              <button
                type="button"
                className={`lang-btn ${lang === "en" ? "active" : ""}`}
                onClick={() => switchLang("en")}
              >
                EN
              </button>
              <button
                type="button"
                className={`lang-btn ${lang === "es" ? "active" : ""}`}
                onClick={() => switchLang("es")}
              >
                ES
              </button>
            </div>

            <span className="nav-chip">
              <span className="dot cyan" />
              {t.preprodChip}
            </span>

            <span
              className="nav-chip"
              title={`ContractsLibrary Settings Policy: ${PREPROD_IDENTIFIERS.settingsPolicyId}`}
            >
              <span
                className={`dot ${settingsPaused === false ? "ok" : settingsPaused === true ? "err" : "warn"}`}
              />
              {t.settingsLabel}:{" "}
              {settingsPaused === null
                ? t.settingsSyncing
                : settingsPaused
                  ? t.settingsPaused
                  : t.settingsLive}
            </span>

            <span className="nav-chip">
              <span className={`dot ${goOnline ? "ok" : "cyan"}`} />
              {goOnline ? t.goOnline : t.goStandalone}
            </span>

            <button
              className="topbar-btn"
              onClick={() => setShowConfigDrawer((v) => !v)}
            >
              {t.providerBtn}: {providerKind.toUpperCase()}
            </button>

            {wallet ? (
              <span className="nav-chip" title={walletAddr}>
                <span className="dot ok" />
                {walletAda}{" "}
                <span style={{ color: "#94a3b8", fontSize: 11 }}>
                  ({formatUsdFromLovelace(walletLovelace, adaUsd)})
                </span>{" "}
                · {shortHex(walletAddr, 8, 5)}
              </span>
            ) : (
              <>
                <select
                  className="topbar-select"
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
                    <option value="lace">Lace Wallet</option>
                  )}
                </select>
                <button
                  className="topbar-connect"
                  onClick={connectWallet}
                  disabled={Boolean(busyAction)}
                >
                  {t.connectWallet}
                </button>
              </>
            )}
          </div>
        </header>
      </div>

      {/* FLAGSHIP ARCHITECTURAL HERO STAGE */}
      <div className="hero-wrap">
        <section className="hero-inner">
          <div>
            <div className="eyebrow">{t.eyebrow}</div>
            <h1>{t.heroTitle}</h1>
            <p className="hero-quote">{t.heroQuote}</p>

            <div className="hero-kpi-strip">
              <div className="hero-kpi">
                <div className="kpi-label">{t.kpiEscrows}</div>
                <div className="kpi-value">{tranches.length}</div>
              </div>
              <div className="hero-kpi gold-accent">
                <div className="kpi-label">{t.kpiValue}</div>
                <div className="kpi-value">
                  {formatAda(totalLockedLovelace)}
                </div>
                <span className="usd-sub">
                  {formatUsdFromLovelace(totalLockedLovelace, adaUsd)}
                </span>
              </div>
              <div className="hero-kpi">
                <div className="kpi-label">{t.kpiAlerts}</div>
                <div
                  className="kpi-value"
                  style={{
                    color:
                      flaggedIncidents.length > 0 ? "#f87171" : "#ffffff",
                  }}
                >
                  {flaggedIncidents.length}
                </div>
              </div>
            </div>
          </div>

          <div className="hero-visual-panel">
            <div className="hero-emblem-frame">
              <img
                src="/aequitas-logo.jpg"
                alt="Aequitas Protocol — Roman Balance Scale & Circuit Emblem"
              />
            </div>
          </div>
        </section>
      </div>

      {/* CLEAN UNDERLINE SUB-NAVIGATION */}
      <div className="subnav-wrap">
        <nav className="subnav">
          <button
            className={`tab-btn ${activeTab === "dashboard" ? "active" : ""}`}
            onClick={() => setActiveTab("dashboard")}
          >
            {t.tabDashboard} ({tranches.length})
          </button>
          <button
            className={`tab-btn ${activeTab === "buyer" ? "active" : ""}`}
            onClick={() => setActiveTab("buyer")}
          >
            {t.tabBuyer}
          </button>
          <button
            className={`tab-btn ${activeTab === "supplier" ? "active" : ""}`}
            onClick={() => setActiveTab("supplier")}
          >
            {t.tabSupplier}
          </button>
          <button
            className={`tab-btn ${activeTab === "arbitrator" ? "active" : ""}`}
            onClick={() => setActiveTab("arbitrator")}
          >
            {t.tabArbitrator}
          </button>
          <button
            className={`tab-btn ${activeTab === "business" ? "active" : ""}`}
            onClick={() => setActiveTab("business")}
          >
            {t.tabBusiness}
          </button>

          <button
            className="btn"
            style={{ marginLeft: "auto", padding: "6px 12px", fontSize: 12 }}
            onClick={() => {
              void refreshChain();
              void fetchGoSaaS();
            }}
            disabled={loadingChain}
          >
            {loadingChain ? t.syncingBtn : t.refreshBtn}
          </button>
        </nav>
      </div>

      {/* MAIN WORKSPACE */}
      <main className="main-container">
        {/* PROVIDER SETTINGS DRAWER */}
        {showConfigDrawer && (
          <section className="drawer-card">
            <div className="card-header" style={{ marginBottom: 12 }}>
              <div>
                <h3>{t.drawerTitle}</h3>
                <p className="card-desc">{t.drawerDesc}</p>
              </div>
              <button
                className="btn"
                onClick={() => setShowConfigDrawer(false)}
              >
                {t.close}
              </button>
            </div>
            <div className="field-row">
              <div className="field">
                <label>{t.drawerProviderLabel}</label>
                <select
                  value={providerKind}
                  onChange={(e) =>
                    setProviderKind(e.target.value as ProviderKind)
                  }
                >
                  <option value="koios">
                    Koios Preprod REST API (Bearer Token / Public Tier)
                  </option>
                  <option value="blockfrost">
                    Blockfrost Preprod API (Project ID / Base URL)
                  </option>
                  <option value="demeter">
                    Demeter Blockfrost-Compatible Endpoint
                  </option>
                </select>
              </div>
              <div className="field">
                <label>{t.drawerKeyLabel}</label>
                <input
                  type="password"
                  placeholder={
                    providerKind === "blockfrost"
                      ? "preprodXXXXXXXXXXXXXXXX..."
                      : "Koios JWT Bearer token"
                  }
                  value={providerKey}
                  onChange={(e) => setProviderKey(e.target.value)}
                />
              </div>
            </div>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 12,
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                {t.validatorLabel}:{" "}
                <span className="mono">
                  {PREPROD_IDENTIFIERS.aequitasScriptAddress}
                </span>
              </span>
              <button
                className="btn btn-navy"
                onClick={() => {
                  setShowConfigDrawer(false);
                  void refreshChain();
                }}
              >
                {t.drawerApplyBtn}
              </button>
            </div>
          </section>
        )}

        {/* STATUS / TX NOTICE */}
        {(busyAction || banner) && (
          <div
            className={`notice ${banner?.kind === "error" ? "error" : banner?.kind === "success" ? "success" : ""}`}
          >
            <div>
              {busyAction ? (
                <strong>{busyAction}</strong>
              ) : (
                <>
                  <span>{banner?.text}</span>
                  {banner?.txHash && (
                    <>
                      {" "}
                      —{" "}
                      <a
                        href={`https://preprod.cardanoscan.io/transaction/${banner.txHash}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {t.inspectCardanoscan}
                      </a>
                    </>
                  )}
                </>
              )}
            </div>
            {!busyAction && banner && (
              <button
                className="btn"
                style={{ padding: "4px 10px", fontSize: 12 }}
                onClick={() => setBanner(null)}
              >
                {t.dismiss}
              </button>
            )}
          </div>
        )}

        {/* TAB 1: ACTIVE SETTLEMENTS */}
        {activeTab === "dashboard" && (
          <div>
            {flaggedIncidents.length > 0 && (
              <div className="notice error">
                <div>
                  <strong>
                    {t.alertPrefix} ({flaggedIncidents[0]!.orderRef}):
                  </strong>{" "}
                  {flaggedIncidents[0]!.incidentReason} ·{" "}
                  {flaggedIncidents[0]!.incidentSource}. {t.alertRecommend}
                </div>
              </div>
            )}

            <div className="card">
              <div className="card-header">
                <div>
                  <h2>{t.dashTitle}</h2>
                  <p className="card-desc">
                    {t.dashDescPrefix}{" "}
                    <span className="mono">
                      {shortHex(
                        PREPROD_IDENTIFIERS.aequitasScriptAddress,
                        20,
                        10,
                      )}
                    </span>{" "}
                    {t.dashDescSuffix}
                  </p>
                </div>
                <button
                  className="btn btn-navy"
                  onClick={() => setActiveTab("buyer")}
                >
                  {t.newTrancheCta}
                </button>
              </div>

              {tranches.length === 0 ? (
                <div className="empty-state">
                  <strong>{t.emptyTitle}</strong>
                  <div style={{ marginTop: 6 }}>
                    {t.emptyBody1}
                    <a
                      href="https://preprod.cardanoscan.io/transaction/a8aab8e4fb24a1c5eebce02ed4dfbf696582bf1d398c8c9719e62921e453d01b"
                      target="_blank"
                      rel="noreferrer"
                    >
                      a8aab8e4…d01b
                    </a>
                    {t.emptyBody2}
                  </div>
                </div>
              ) : (
                <div className="tranche-stack">
                  {tranches.map((tr) => {
                    const key = `${tr.utxo.input.txHash}#${tr.utxo.input.outputIndex}`;
                    const actualLovelace = getActualUtxoLovelace(tr);
                    const status = getTrancheStatus(
                      tr.datum,
                      effectiveChainNowMs,
                    );
                    const badge = getStatusBadge(status, lang);
                    const matchedAtt = tr.datum.proofHash
                      ? attestations[tr.datum.proofHash.toLowerCase()]
                      : undefined;
                    const matchedOrder = orders.find(
                      (o) =>
                        o.fundTxHash === tr.utxo.input.txHash ||
                        (tr.datum.proofHash &&
                          o.proofHash === tr.datum.proofHash),
                    );
                    const verification = verifyResults[key];

                    const isBuyer =
                      walletKeyHash !== "" &&
                      tr.datum.buyer.hash === walletKeyHash;
                    const isSupplier =
                      walletKeyHash !== "" &&
                      tr.datum.supplier.hash === walletKeyHash;
                    const isArb =
                      walletKeyHash !== "" &&
                      tr.datum.arbitrator.hash === walletKeyHash;

                    const hasProof = tr.datum.proofHash !== null;
                    const isFrozen = status === "PAUSED_DISPUTE";
                    const isClaimable =
                      status === "READY_TO_CLAIM" ||
                      status === "PAUSE_EXPIRED_CLAIMABLE";

                    return (
                      <div
                        key={key}
                        className={`tranche-card ${matchedOrder?.incidentFlagged ? "flagged" : ""}`}
                      >
                        <div className="tranche-top">
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              flexWrap: "wrap",
                            }}
                          >
                            <strong
                              style={{
                                fontSize: 17,
                                color: "var(--navy-950)",
                              }}
                            >
                              {formatAda(actualLovelace)}
                            </strong>
                            <span className="usd-sub">
                              {formatUsdFromLovelace(actualLovelace, adaUsd)}
                            </span>
                            {matchedOrder && (
                              <span className="badge">
                                {matchedOrder.orderRef} ·{" "}
                                {matchedOrder.supplierCompany}
                              </span>
                            )}
                            <span
                              className="mono"
                              style={{ color: "var(--text-muted)" }}
                            >
                              {shortHex(tr.utxo.input.txHash, 10, 6)}#
                              {tr.utxo.input.outputIndex}
                            </span>
                          </div>

                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            {(tr.datum.arbitrator.hash === tr.datum.buyer.hash ||
                              tr.datum.arbitrator.hash ===
                                tr.datum.supplier.hash) && (
                              <span
                                className="badge warn"
                                title={
                                  lang === "es"
                                    ? "El árbitro de este tramo coincide con el Comprador o el Proveedor (aceptable solo en pruebas/demo)."
                                    : "This tranche's arbitrator matches Buyer or Supplier (acceptable for demo/testing only)."
                                }
                              >
                                {lang === "es"
                                  ? "⚠ Árbitro no neutral (Demo)"
                                  : "⚠ Non-Neutral Arbitrator (Demo)"}
                              </span>
                            )}
                            {tr.datum.pauseUsed && (
                              <span className="badge warn">
                                {t.singleHoldConsumed}
                              </span>
                            )}
                            <span className={badge.cls}>{badge.label}</span>
                          </div>
                        </div>

                        {/* 4-STAGE VISUAL LIFECYCLE STEPPER */}
                        <div className="stepper">
                          <div className="step-node done">{t.step1}</div>
                          <div
                            className={`step-node ${hasProof ? "done" : "current"}`}
                          >
                            {t.step2}
                          </div>
                          <div
                            className={`step-node ${
                              isFrozen
                                ? "frozen"
                                : isClaimable
                                  ? "done"
                                  : hasProof
                                    ? "current"
                                    : ""
                            }`}
                          >
                            {isFrozen ? t.step3Hold : t.step3Inspect}
                          </div>
                          <div
                            className={`step-node ${isClaimable ? "current" : ""}`}
                          >
                            {t.step4}
                          </div>
                        </div>

                        <div className="meta-grid">
                          <div className="meta-item">
                            <span>{t.metaBuyer}</span>
                            <strong className="mono">
                              {shortHex(tr.datum.buyer.hash, 10, 6)}
                            </strong>{" "}
                            {isBuyer && (
                              <em className="badge ok">{t.youBadge}</em>
                            )}
                          </div>
                          <div className="meta-item">
                            <span>{t.metaSupplier}</span>
                            <strong className="mono">
                              {shortHex(tr.datum.supplier.hash, 10, 6)}
                            </strong>{" "}
                            {isSupplier && (
                              <em className="badge ok">{t.youBadge}</em>
                            )}
                          </div>
                          <div className="meta-item">
                            <span>{t.metaArbitrator}</span>
                            <strong className="mono">
                              {shortHex(tr.datum.arbitrator.hash, 10, 6)}
                            </strong>{" "}
                            {isArb && (
                              <em className="badge ok">{t.youBadge}</em>
                            )}
                          </div>
                          <div className="meta-item">
                            <span>
                              {tr.datum.proofHash === null
                                ? t.deadlineProof
                                : tr.datum.pauseUntil !== null
                                  ? t.deadlineHold
                                  : t.deadlineInspect}
                            </span>
                            <strong
                              style={{
                                color: "var(--navy-900)",
                                fontVariantNumeric: "tabular-nums",
                              }}
                            >
                              {tr.datum.proofHash === null
                                ? formatCountdown(
                                    tr.datum.deliveryDeadline,
                                    nowMs,
                                    t.windowElapsed,
                                  )
                                : tr.datum.pauseUntil !== null
                                  ? formatCountdown(
                                      tr.datum.pauseUntil,
                                      nowMs,
                                      t.windowElapsed,
                                    )
                                  : formatCountdown(
                                      tr.datum.claimableAfter,
                                      nowMs,
                                      t.windowElapsed,
                                    )}
                            </strong>
                          </div>
                        </div>

                        {tr.datum.proofHash && (
                          <div className="proof-box">
                            <div style={{ color: "var(--text-secondary)" }}>
                              <strong>{t.onChainHash}</strong>{" "}
                              <span className="mono">{tr.datum.proofHash}</span>
                            </div>
                            {matchedAtt && (
                              <div
                                style={{
                                  marginTop: 4,
                                  color: "var(--ok-text)",
                                  fontWeight: 500,
                                }}
                              >
                                {t.verifiedRecord} ({matchedAtt.payload.orderRef}{" "}
                                · {matchedAtt.payload.operatorId}): &ldquo;
                                {matchedAtt.payload.payloadSummary}&rdquo;
                              </div>
                            )}

                            {/* Buyer Independent Local Document Verification (Zero Upload) */}
                            <div
                              style={{
                                marginTop: 10,
                                paddingTop: 10,
                                borderTop: "1px dashed var(--border)",
                                display: "flex",
                                flexWrap: "wrap",
                                alignItems: "center",
                                gap: 10,
                              }}
                            >
                              <label
                                style={{
                                  fontSize: 12,
                                  fontWeight: 600,
                                  color: "var(--navy-900)",
                                  cursor: "pointer",
                                }}
                              >
                                {lang === "es"
                                  ? "Verificar documento recibido (PDF local):"
                                  : "Verify received document (local PDF):"}
                                <input
                                  type="file"
                                  style={{ marginLeft: 8, fontSize: 11.5 }}
                                  onChange={(e) =>
                                    void handleVerifyDeliveredFile(
                                      key,
                                      tr.datum.proofHash!,
                                      e.target.files?.[0],
                                    )
                                  }
                                />
                              </label>
                              {verification && (
                                <span
                                  className={`badge ${verification.matches ? "ok" : "err"}`}
                                >
                                  {verification.matches
                                    ? lang === "es"
                                      ? `✓ Coincide exactamente con el SHA-256 on-chain (${verification.fileName})`
                                      : `✓ Matches on-chain SHA-256 (${verification.fileName})`
                                    : lang === "es"
                                      ? `✗ No coincide — archivo alterado (${verification.fileName})`
                                      : `✗ Hash mismatch — file differs (${verification.fileName})`}
                                </span>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="actions-bar">
                          {status === "AWAITING_PROOF" &&
                            (isSupplier || !wallet ? (
                              <button
                                className="btn btn-navy"
                                onClick={() => {
                                  setSelectedTrancheKey(key);
                                  setActiveTab("supplier");
                                }}
                              >
                                {t.btnSubmitProof}
                              </button>
                            ) : (
                              <span className="badge">
                                {lang === "es"
                                  ? "Solo el Proveedor puede anclar prueba"
                                  : "Supplier wallet required to anchor proof"}
                              </span>
                            ))}
                          {status === "EXPIRED_UNPROVEN" &&
                            (isBuyer ? (
                              <button
                                className="btn btn-danger-outline"
                                onClick={() => handleReclaimExpired(tr)}
                                disabled={Boolean(busyAction)}
                              >
                                {t.btnReclaim}
                              </button>
                            ) : (
                              <span className="badge">
                                {lang === "es"
                                  ? "Solo el Comprador puede reclamar el capital vencido"
                                  : "Buyer wallet required to reclaim expired principal"}
                              </span>
                            ))}
                          {status === "IN_REVIEW" &&
                            !tr.datum.pauseUsed &&
                            (isBuyer ? (
                              <button
                                className="btn btn-danger-outline"
                                onClick={() => handlePauseTranche(tr)}
                                disabled={Boolean(busyAction)}
                              >
                                {t.btnPause}
                              </button>
                            ) : (
                              <span className="badge">
                                {lang === "es"
                                  ? "Solo el Comprador puede activar el Freno Justo"
                                  : "Buyer wallet required to trigger Fair-Hold"}
                              </span>
                            ))}
                          {status === "PAUSED_DISPUTE" &&
                            (isArb ? (
                              <>
                                <button
                                  className="btn btn-positive"
                                  onClick={() => handleResolveDispute(tr, true)}
                                  disabled={Boolean(busyAction)}
                                >
                                  {t.btnArbSupplier}
                                </button>
                                <button
                                  className="btn btn-danger-outline"
                                  onClick={() =>
                                    handleResolveDispute(tr, false)
                                  }
                                  disabled={Boolean(busyAction)}
                                >
                                  {t.btnArbBuyer}
                                </button>
                              </>
                            ) : (
                              <span className="badge warn">
                                {lang === "es"
                                  ? "Solo el Árbitro designado puede resolver durante la pausa"
                                  : "Designated Arbitrator wallet required to resolve dispute"}
                              </span>
                            ))}
                          {isClaimable &&
                            (isSupplier ? (
                              <button
                                className="btn btn-positive"
                                onClick={() => handleClaimTranche(tr)}
                                disabled={Boolean(busyAction)}
                              >
                                {t.btnClaim}
                              </button>
                            ) : (
                              <span className="badge ok">
                                {lang === "es"
                                  ? "Listo para cobro por la wallet del Proveedor"
                                  : "Unlocked for Supplier wallet to claim"}
                              </span>
                            ))}
                          <a
                            className="btn"
                            href={`https://preprod.cardanoscan.io/transaction/${tr.utxo.input.txHash}`}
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

        {/* TAB 2: BUYER — NEW PAYMENT TRANCHE */}
        {activeTab === "buyer" && (
          <div className="grid-2">
            <div className="card">
              <div className="card-header">
                <div>
                  <h2>{t.buyerTitle}</h2>
                  <p className="card-desc">{t.buyerDesc}</p>
                </div>
              </div>

              <div className="field-row">
                <div className="field">
                  <label>{t.lblPoRef}</label>
                  <input
                    value={orderRef}
                    onChange={(e) => setOrderRef(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>{t.lblAmount}</label>
                  <input
                    type="number"
                    min="2"
                    value={amountAda}
                    onChange={(e) => setAmountAda(e.target.value)}
                  />
                  <div className="usd-sub" style={{ marginTop: 4 }}>
                    {adaUsd !== null ? (
                      <>
                        ≈ $
                        {(
                          (Number.isFinite(Number(amountAda))
                            ? Number(amountAda)
                            : 0) * adaUsd
                        ).toLocaleString("en-US", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{" "}
                        USD{" "}
                        <span style={{ opacity: 0.75 }}>
                          (1 ADA ≈ ${adaUsd.toFixed(2)})
                        </span>
                      </>
                    ) : (
                      "—"
                    )}
                  </div>
                </div>
              </div>

              <div className="field-row">
                <div className="field">
                  <label>{t.lblBuyerOrg}</label>
                  <input
                    value={buyerCompany}
                    onChange={(e) => setBuyerCompany(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>{t.lblSupplierOrg}</label>
                  <input
                    value={supplierCompany}
                    onChange={(e) => setSupplierCompany(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label>{t.lblSupplierAddr}</label>
                <input
                  placeholder={t.addrPlaceholder}
                  value={supplierAddrInput}
                  onChange={(e) => setSupplierAddrInput(e.target.value)}
                />
              </div>

              <div className="field">
                <label>{t.lblArbAddr}</label>
                <input
                  placeholder={t.addrPlaceholder}
                  value={arbitratorAddrInput}
                  onChange={(e) => setArbitratorAddrInput(e.target.value)}
                />
                {walletAddr &&
                  (!arbitratorAddrInput.trim() ||
                    arbitratorAddrInput.trim() === walletAddr ||
                    arbitratorAddrInput.trim() ===
                      (supplierAddrInput.trim() || walletAddr)) && (
                    <div
                      className="badge warn"
                      style={{
                        marginTop: 6,
                        display: "inline-block",
                        whiteSpace: "normal",
                      }}
                    >
                      {lang === "es"
                        ? "⚠ Modo demo: el Árbitro coincide con el Comprador o Proveedor. En producción asigná un tercero neutral o Smart Wallet 2-de-3."
                        : "⚠ Demo mode: Arbitrator matches Buyer or Supplier. In production, assign an independent 3rd party or 2-of-3 Smart Wallet."}
                    </div>
                  )}
              </div>

              <div className="field">
                <label>{t.lblProfile}</label>
                <select
                  value={windowPreset}
                  onChange={(e) =>
                    setWindowPreset(e.target.value as "demo" | "prod")
                  }
                >
                  <option value="demo">{t.profileDemo}</option>
                  <option value="prod">{t.profileProd}</option>
                </select>
              </div>

              <div className="field">
                <label>{t.lblSla}</label>
                <input
                  value={serviceSla}
                  onChange={(e) => setServiceSla(e.target.value)}
                />
              </div>

              <button
                className="btn btn-navy"
                style={{ width: "100%", padding: "10px 16px" }}
                onClick={handleFundTranche}
                disabled={Boolean(busyAction)}
              >
                {t.btnFund}
              </button>
            </div>

            <div className="card">
              <div className="card-header">
                <div>
                  <h3>{t.invTitle}</h3>
                  <p className="card-desc">{t.invDesc}</p>
                </div>
              </div>

              <ul className="spec-list">
                <li>
                  <strong>{t.inv1Title}</strong>
                  {t.inv1Body}
                </li>
                <li>
                  <strong>{t.inv2Title}</strong>
                  {t.inv2Body}
                </li>
                <li>
                  <strong>{t.inv3Title}</strong>
                  {t.inv3Body}
                </li>
                <li>
                  <strong>{t.inv4Title}</strong>
                  {t.inv4Body}
                </li>
              </ul>
            </div>
          </div>
        )}

        {/* TAB 3: SUPPLIER DELIVERY ATTESTATION */}
        {activeTab === "supplier" && (
          <div className="grid-2">
            <div className="card">
              <div className="card-header">
                <div>
                  <h2>{t.supTitle}</h2>
                  <p className="card-desc">{t.supDesc}</p>
                </div>
              </div>

              <div className="field">
                <label>{t.lblTargetTranche}</label>
                <select
                  value={selectedTrancheKey}
                  onChange={(e) => setSelectedTrancheKey(e.target.value)}
                >
                  <option value="">{t.selectTranchePlaceholder}</option>
                  {tranches
                    .filter((tr) => tr.datum.proofHash === null)
                    .map((tr) => {
                      const k = `${tr.utxo.input.txHash}#${tr.utxo.input.outputIndex}`;
                      return (
                        <option key={k} value={k}>
                          {formatAda(tr.datum.amountLovelace)} (
                          {formatUsdFromLovelace(
                            tr.datum.amountLovelace,
                            adaUsd,
                          )}
                          ) · {shortHex(k, 16, 6)}
                        </option>
                      );
                    })}
                </select>
              </div>

              <div className="field-row">
                <div className="field">
                  <label>{t.lblPoRef}</label>
                  <input
                    value={proofOrderRef}
                    onChange={(e) => setProofOrderRef(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>{t.lblOperatorId}</label>
                  <input
                    value={operatorId}
                    onChange={(e) => setOperatorId(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label>{t.lblFileDrop}</label>
                <div className="file-dropzone">
                  <input
                    type="file"
                    onChange={(e) =>
                      void handleLocalFileSelect(e.target.files?.[0])
                    }
                  />
                  <span
                    style={{ fontSize: 12, color: "var(--text-muted)" }}
                  >
                    {t.fileDropHint}
                  </span>
                  {attachedFileInfo && (
                    <div
                      className="mono"
                      style={{
                        fontSize: 11.5,
                        color: "var(--ok-text)",
                        fontWeight: 600,
                      }}
                    >
                      ✓ {t.fileHashedMsg} {attachedFileInfo.name} →{" "}
                      {shortHex(attachedFileInfo.sha256, 12, 10)}
                    </div>
                  )}
                </div>
              </div>

              <div className="field">
                <label>{t.lblEquipSource}</label>
                <input
                  value={equipmentSource}
                  onChange={(e) => setEquipmentSource(e.target.value)}
                />
              </div>

              <div className="field">
                <label>{t.lblSummary}</label>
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
                        text: `SHA-256: ${s.proofHash}`,
                      });
                    } catch (e) {
                      setBanner({
                        kind: "error",
                        text: e instanceof Error ? e.message : String(e),
                      });
                    }
                  }}
                >
                  {t.btnHashOnly}
                </button>
                <button
                  className="btn btn-navy"
                  style={{ flex: 1 }}
                  onClick={() => handleSealAndAnchorOnChain()}
                  disabled={Boolean(busyAction)}
                >
                  {t.btnSealAnchor}
                </button>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <div>
                  <h3>{t.inspTitle}</h3>
                  <p className="card-desc">{t.inspDesc}</p>
                </div>
              </div>

              {lastSealed ? (
                <div>
                  <div className="field">
                    <label>{t.lblCommitment}</label>
                    <pre className="code-surface">{lastSealed.proofHash}</pre>
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>{t.lblCanonicalJson}</label>
                    <pre className="code-surface">
                      {JSON.stringify(
                        JSON.parse(lastSealed.canonicalJson),
                        null,
                        2,
                      )}
                    </pre>
                  </div>
                </div>
              ) : (
                <div className="empty-state">{t.inspEmpty}</div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: ARBITRATION */}
        {activeTab === "arbitrator" && (
          <div className="card">
            <div className="card-header">
              <div>
                <h2>{t.arbTitle}</h2>
                <p className="card-desc">{t.arbDesc}</p>
              </div>
            </div>

            {tranches.filter(
              (tr) => getTrancheStatus(tr.datum, nowMs) === "PAUSED_DISPUTE",
            ).length === 0 ? (
              <div className="empty-state">{t.arbEmpty}</div>
            ) : (
              <div className="tranche-stack">
                {tranches
                  .filter(
                    (tr) =>
                      getTrancheStatus(tr.datum, nowMs) === "PAUSED_DISPUTE",
                  )
                  .map((tr) => {
                    const key = `${tr.utxo.input.txHash}#${tr.utxo.input.outputIndex}`;
                    return (
                      <div key={key} className="tranche-card flagged">
                        <div className="tranche-top">
                          <strong>
                            {t.disputedPrincipal}{" "}
                            {formatAda(tr.datum.amountLovelace)}{" "}
                            <span className="usd-sub">
                              (
                              {formatUsdFromLovelace(
                                tr.datum.amountLovelace,
                                adaUsd,
                              )}
                              )
                            </span>
                          </strong>
                          <span className="badge err">
                            {t.windowClosesIn}{" "}
                            {formatCountdown(
                              tr.datum.pauseUntil!,
                              nowMs,
                              t.windowElapsed,
                            )}
                          </span>
                        </div>
                        <div
                          className="mono"
                          style={{
                            marginTop: 10,
                            color: "var(--text-secondary)",
                          }}
                        >
                          {t.anchoredProof} {tr.datum.proofHash}
                        </div>
                        <div className="actions-bar">
                          <button
                            className="btn btn-positive"
                            onClick={() => handleResolveDispute(tr, true)}
                            disabled={Boolean(busyAction)}
                          >
                            {t.btnReleaseSupplier}
                          </button>
                          <button
                            className="btn btn-danger-outline"
                            onClick={() => handleResolveDispute(tr, false)}
                            disabled={Boolean(busyAction)}
                          >
                            {t.btnRefundBuyer}
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: PLEROMA IIOT & SAAS ECONOMICS */}
        {activeTab === "business" && (
          <div>
            <div className="grid-equal">
              <div className="card">
                <div className="card-header">
                  <div>
                    <h2>{t.pleromaTitle}</h2>
                    <p className="card-desc">{t.pleromaDesc}</p>
                  </div>
                </div>

                <div className="field">
                  <label>{t.lblMonitoredOrder}</label>
                  <input
                    value={alertOrderRef}
                    onChange={(e) => setAlertOrderRef(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>{t.lblExcursionEvent}</label>
                  <textarea
                    value={alertMessage}
                    onChange={(e) => setAlertMessage(e.target.value)}
                  />
                </div>
                <button
                  className="btn btn-danger-outline"
                  onClick={handleSimulatePleromaWebhook}
                  disabled={Boolean(busyAction)}
                >
                  {t.btnSimWebhook}
                </button>
              </div>

              <div className="card">
                <div className="card-header">
                  <div>
                    <h2>{t.revTitle}</h2>
                    <p className="card-desc">{t.revDesc}</p>
                  </div>
                </div>

                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t.thPlan}</th>
                      <th>{t.thSub}</th>
                      <th>{t.thScope}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>
                        <strong>{t.plan1Name}</strong>
                      </td>
                      <td>{t.plan1Price}</td>
                      <td>{t.plan1Scope}</td>
                    </tr>
                    <tr>
                      <td>
                        <strong>{t.plan2Name}</strong>
                      </td>
                      <td>{t.plan2Price}</td>
                      <td>{t.plan2Scope}</td>
                    </tr>
                    <tr>
                      <td>
                        <strong>{t.plan3Name}</strong>
                      </td>
                      <td>{t.plan3Price}</td>
                      <td>{t.plan3Scope}</td>
                    </tr>
                  </tbody>
                </table>

                <p
                  style={{
                    fontSize: 12.5,
                    color: "var(--text-secondary)",
                    marginTop: 14,
                    marginBottom: 0,
                  }}
                >
                  {t.unitEcon}
                </p>
              </div>
            </div>

            <div className="card" style={{ marginTop: 22 }}>
              <div className="card-header">
                <div>
                  <h2>{t.auditTitle}</h2>
                  <p className="card-desc">
                    {t.auditDescPrefix}{" "}
                    <code>{PREPROD_IDENTIFIERS.aequitasScriptAddress}</code>.
                  </p>
                </div>
              </div>

              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t.thStage}</th>
                    <th>{t.thRole}</th>
                    <th>{t.thVerification}</th>
                    <th>{t.thTx}</th>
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
          </div>
        )}
      </main>

      {/* --- INTERACTIVE 3-SCREEN PRODUCT WALKTHROUGH ("INSIDE THE PLATFORM") --- */}
      <WorkspacePreview lang={lang} adaUsdRate={adaUsd} />

      {/* --- EDITORIAL LANDING BAND 1: 4-STAGE PROTOCOL MECHANICS --- */}
      <section className="landing-band">
        <div className="landing-inner">
          <div className="section-head">
            <div className="eyebrow">{t.landingFlowEyebrow}</div>
            <h2>{t.landingFlowTitle}</h2>
            <p>{t.landingFlowSub}</p>
          </div>

          <div className="flow-grid">
            <article className="flow-card">
              <span className="flow-num">{t.flow1Num}</span>
              <h3>{t.flow1Title}</h3>
              <p>{t.flow1Body}</p>
            </article>
            <article className="flow-card">
              <span className="flow-num">{t.flow2Num}</span>
              <h3>{t.flow2Title}</h3>
              <p>{t.flow2Body}</p>
            </article>
            <article className="flow-card">
              <span className="flow-num">{t.flow3Num}</span>
              <h3>{t.flow3Title}</h3>
              <p>{t.flow3Body}</p>
            </article>
            <article className="flow-card">
              <span className="flow-num">{t.flow4Num}</span>
              <h3>{t.flow4Title}</h3>
              <p>{t.flow4Body}</p>
            </article>
          </div>
        </div>
      </section>

      {/* --- EDITORIAL LANDING BAND 2: REAL-WORLD B2B USE CASES --- */}
      <section className="landing-band subtle">
        <div className="landing-inner">
          <div className="section-head">
            <div className="eyebrow">{t.landingUseEyebrow}</div>
            <h2>{t.landingUseTitle}</h2>
          </div>

          <div className="usecase-grid">
            <article className="usecase-card">
              <span className="usecase-tag">{t.use1Tag}</span>
              <h3>{t.use1Title}</h3>
              <p>{t.use1Body}</p>
            </article>
            <article className="usecase-card">
              <span className="usecase-tag">{t.use2Tag}</span>
              <h3>{t.use2Title}</h3>
              <p>{t.use2Body}</p>
            </article>
            <article className="usecase-card">
              <span className="usecase-tag">{t.use3Tag}</span>
              <h3>{t.use3Title}</h3>
              <p>{t.use3Body}</p>
            </article>
            <article className="usecase-card">
              <span className="usecase-tag">{t.use4Tag}</span>
              <h3>{t.use4Title}</h3>
              <p>{t.use4Body}</p>
            </article>
          </div>
        </div>
      </section>

      {/* --- EDITORIAL LANDING BAND 3: ENGINEERING SCOPE (WHAT IT IS / IS NOT) --- */}
      <section className="landing-band">
        <div className="landing-inner">
          <div className="section-head">
            <div className="eyebrow">{t.scopeEyebrow}</div>
            <h2>{t.scopeTitle}</h2>
          </div>

          <div className="scope-grid">
            <div className="scope-box">
              <h3>{t.scopeIsTitle}</h3>
              <ul className="scope-items">
                <li>{t.scopeIs1}</li>
                <li>{t.scopeIs2}</li>
                <li>{t.scopeIs3}</li>
              </ul>
            </div>

            <div className="scope-box not-box">
              <h3>{t.scopeNotTitle}</h3>
              <ul className="scope-items">
                <li>{t.scopeNot1}</li>
                <li>{t.scopeNot2}</li>
                <li>{t.scopeNot3}</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* --- TREETECH ENGINEERING STUDIO SIGNATURE BAND --- */}
      <section className="treetech-studio-band">
        <div className="treetech-studio-card">
          <div className="treetech-studio-left">
            <div className="treetech-logo-box">
              <img src="/treetech-logo.png" alt="TreeTech Engineering Studio" />
            </div>
            <div>
              <div className="eyebrow" style={{ marginBottom: 4 }}>
                {lang === "es"
                  ? "Estudio de Ingeniería de Software e IIoT"
                  : "Software & Industrial IoT Engineering Studio"}
              </div>
              <h3
                style={{
                  margin: "0 0 6px",
                  fontSize: 18,
                  color: "var(--navy-950)",
                }}
              >
                {lang === "es"
                  ? "Desarrollado por TreeTech · Bahía Blanca, Argentina"
                  : "Engineered by TreeTech · Bahía Blanca, Argentina"}
              </h3>
              <p
                style={{
                  margin: 0,
                  fontSize: 13.5,
                  color: "var(--text-secondary)",
                  lineHeight: 1.58,
                }}
              >
                {lang === "es"
                  ? "Conectamos procesos físicos, sistemas heterogéneos y backends concurrentes en Go con reglas de liquidación verificables en Cardano."
                  : "Bridging industrial operations, heterogeneous data sources, and concurrent Go backends with deterministic settlement on Cardano."}
              </p>
            </div>
          </div>
          <a
            href="https://www.treetech.ar"
            target="_blank"
            rel="noreferrer"
            className="btn btn-navy"
          >
            www.treetech.ar ↗
          </a>
        </div>
      </section>

      {/* --- CORPORATE FOOTER --- */}
      <footer className="corp-footer">
        <div className="corp-footer-inner">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <AequitasLogoMark size={28} />
            <span>{t.footerLine}</span>
          </div>
          <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
            <a href="https://www.treetech.ar" target="_blank" rel="noreferrer">
              TreeTech Engineering ↗
            </a>
            <a
              href="https://github.com/nicocastronc/aequitas-protocol"
              target="_blank"
              rel="noreferrer"
            >
              GitHub Repository ↗
            </a>
            <a
              href={`https://preprod.cardanoscan.io/address/${PREPROD_IDENTIFIERS.aequitasScriptAddress}`}
              target="_blank"
              rel="noreferrer"
            >
              Preprod Validator ↗
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

import type { TrancheStatus } from "aequitas-off-chain";

export type Lang = "en" | "es";

export const COPY = {
  en: {
    brandSub: "Protocol · Cardano",
    preprodChip: "Preprod Testnet",
    settingsLabel: "Settings",
    settingsSyncing: "Syncing",
    settingsPaused: "Paused",
    settingsLive: "Operational",
    goOnline: "Go ALCOA+ Engine",
    goStandalone: "WebCrypto Standalone",
    providerBtn: "Provider",
    connectWallet: "Connect Wallet",
    eyebrow: "TreeTech Engineering · Programmable Commercial Custody",
    heroTitle: "Equitable B2B settlements on Cardano.",
    heroQuote:
      "In Roman jurisprudence, Aequitas is not blind punishment — it is the proportional scale that prevents either counterparty from dominating the other. Cryptographic ALCOA+ delivery proofs protect the buyer against non-delivery; a mathematically bounded, non-chainable dispute window protects the supplier's working capital.",
    kpiEscrows: "Active Escrows",
    kpiValue: "Protected Value",
    kpiAlerts: "IIoT Alerts",
    tabDashboard: "Active Settlements",
    tabBuyer: "New Payment Tranche",
    tabSupplier: "Delivery Attestation",
    tabArbitrator: "Arbitration",
    tabBusiness: "Pleroma IIoT & Economics",
    refreshBtn: "Refresh Ledger",
    syncingBtn: "Syncing…",
    dismiss: "Dismiss",
    close: "Close",
    inspectCardanoscan: "Inspect on Cardanoscan Preprod ↗",
    windowElapsed: "Window Elapsed",

    // Provider drawer
    drawerTitle: "Chain Provider Configuration",
    drawerDesc:
      "Reads VITE_BLOCKFROST_API_KEY or VITE_KOIOS_API_KEY from .env, or accepts a runtime override below.",
    drawerProviderLabel: "Cardano Preprod Provider",
    drawerKeyLabel: "API Key / Token",
    drawerApplyBtn: "Apply & Reload Preprod",
    validatorLabel: "Aequitas Validator",

    // Dashboard tab
    alertPrefix: "Pleroma Operational Excursion",
    alertRecommend:
      "Recommended buyer action: activate the single bounded Fair-Hold review freeze.",
    dashTitle: "Active On-Chain Settlement Tranches",
    dashDescPrefix: "Live UTxOs locked at",
    dashDescSuffix: "on Cardano Preprod.",
    newTrancheCta: "+ New Payment Tranche",
    emptyTitle: "No unspent tranches currently locked.",
    emptyBody1: "Our verified Preprod lifecycle tranche (",
    emptyBody2:
      ") has already completed settlement. Create a new payment tranche to test the live state machine with your connected wallet.",
    singleHoldConsumed: "Single-Hold Consumed (Non-Chainable)",
    step1: "01. Funded",
    step2: "02. ALCOA+ Attested",
    step3Hold: "03. Bounded Hold Active",
    step3Inspect: "03. Inspection Window",
    step4: "04. Settlement Unlocked",
    metaBuyer: "Buyer Credential",
    metaSupplier: "Supplier Credential",
    metaArbitrator: "Neutral Arbitrator",
    youBadge: "You",
    deadlineProof: "Proof Deadline",
    deadlineHold: "Hold Auto-Expiry",
    deadlineInspect: "Inspection Remaining",
    onChainHash: "On-Chain SHA-256 Commitment:",
    verifiedAlcoa: "Verified ALCOA+ Record",
    btnSubmitProof: "Submit ALCOA+ Delivery Proof",
    btnReclaim: "Reclaim Unproven Principal (Buyer)",
    btnPause: "Activate 1x Bounded Fair-Hold (Buyer)",
    btnArbSupplier: "Arbitrator: Release to Supplier",
    btnArbBuyer: "Arbitrator: Refund Buyer",
    btnClaim: "Claim Settled Principal (Supplier)",

    // Buyer tab
    buyerTitle: "Create B2B Payment Tranche",
    buyerDesc:
      "Locks principal in the Aequitas Plutus V3 validator governed by IOG's ContractsLibrary Settings.",
    lblPoRef: "Purchase Order Reference",
    lblAmount: "Principal Amount (tADA)",
    lblBuyerOrg: "Buyer Organization",
    lblSupplierOrg: "Supplier Organization",
    lblSupplierAddr: "Supplier Preprod Address",
    lblArbAddr: "Neutral Arbitrator Preprod Address",
    addrPlaceholder:
      "addr_test1... (defaults to connected wallet for single-wallet testing)",
    lblProfile: "Window & Hold Profile",
    profileDemo:
      "Interactive Demo Profile (1h proof deadline · 3m inspection · 4m bounded hold)",
    profileProd:
      "Standard Commercial SLA (7d proof deadline · 48h inspection · 7d bounded hold)",
    lblSla: "Commercial SLA Specification",
    btnFund: "Sign & Fund Tranche on Cardano Preprod",
    invTitle: "Symmetric Protocol Invariants",
    invDesc:
      "Verified across 20 unit & exploit-defense tests in on-chain/validators/aequitas.ak.",
    inv1Title: "Mandatory Cryptographic Proof",
    inv1Body:
      "The supplier cannot withdraw principal while proof_hash == None. If delivery_deadline passes without evidence, the buyer recovers 100% via ReclaimExpired.",
    inv2Title: "Bounded, Non-Chainable Hold (Anti-Griefing)",
    inv2Body:
      "During inspection, the buyer may invoke Pause exactly once (pause_used flips permanently to True). Transaction validity spans are capped at 15 minutes so future deadlines cannot be artificially inflated.",
    inv3Title: "Automatic Expiry Fallback",
    inv3Body:
      "If no arbitration ruling occurs before pause_until, arbitrator authority expires and the supplier regains unilateral Claim rights.",
    inv4Title: "Smart Wallet & DAO Compatibility",
    inv4Body:
      "Actor permissions compose natively with contracts_library/authorization.is_authorized (key signatures and script withdraw-0).",

    // Supplier tab
    supTitle: "Seal ALCOA+ Delivery Attestation",
    supDesc:
      "Computes a canonical 32-byte SHA-256 digest and anchors it into the tranche UTxO inline datum via SubmitProof.",
    lblTargetTranche: "Target Funded Tranche (Awaiting Proof)",
    selectTranchePlaceholder: "-- Select funded tranche UTxO --",
    lblOperatorId: "Operator / Edge Node ID (Attributable)",
    lblEquipSource: "Equipment / Data Source",
    lblSummary: "Batch Compliance & Delivery Summary (Legible)",
    btnHashOnly: "Compute SHA-256 Only",
    btnSealAnchor: "Seal & Anchor Proof on Cardano Preprod",
    inspTitle: "Canonical Digest Inspector",
    inspDesc:
      "High-frequency operational logs remain off-chain; Cardano anchors the 32-byte commitment driving settlement rules.",
    lblCommitment: "32-Byte SHA-256 Commitment",
    lblCanonicalJson: "Canonical ALCOA+ JSON Payload",
    inspEmpty:
      "Compute or submit an attestation to inspect the deterministic JSON structure and its 256-bit digest.",

    // Arbitrator tab
    arbTitle: "Neutral Arbitration Queue",
    arbDesc:
      "Non-custodial dispute resolution: the validator restricts arbitration strictly to tx_upper < pause_until and enforces direct payout to Buyer or Supplier (the arbitrator can never divert funds elsewhere).",
    arbEmpty: "No payment tranches are currently under an active dispute hold.",
    disputedPrincipal: "Disputed Principal:",
    windowClosesIn: "Window Closes In:",
    anchoredProof: "Anchored Proof Hash:",
    btnReleaseSupplier: "Release Principal to Supplier",
    btnRefundBuyer: "Refund Principal to Buyer",

    // Business & Pleroma tab
    pleromaTitle: "Pleroma IIoT Webhook Integration",
    pleromaDesc:
      "Connects industrial monitoring platforms (such as TreeTech's Pleroma) to the Go SaaS API (POST /api/webhooks/pleroma) so verified SLA excursions immediately flag an order for bounded hold.",
    lblMonitoredOrder: "Monitored Purchase Order Reference",
    lblExcursionEvent: "Operational Excursion Event",
    btnSimWebhook: "Simulate Pleroma Excursion Webhook",
    revTitle: "B2B SaaS Revenue Model",
    revDesc:
      "Targets measured AlphaGrowth Cardano DeFi gaps: Business Smart Accounts (50.0/100) & Treasury (43.8/100).",
    thPlan: "Plan",
    thSub: "Subscription",
    thScope: "Operational Scope",
    plan1Scope: "Up to 5 supplier streams + ALCOA+ SHA-256 sealing",
    plan2Scope: "30 active streams + Smart Wallet M-of-N + Go REST API",
    plan3Scope: "Unlimited streams + Pleroma automated alert webhooks",
    unitEcon:
      "Unit Economics: 15 Operations Pro SMEs generate ~$3,000 MRR ($36k ARR) on lightweight non-custodial infrastructure, supplemented by an optional 20 bps (0.2%) settlement fee on high-volume industrial contracts.",
    auditTitle: "Verified Cardano Preprod Deployment & Audit Trail",
    auditDescPrefix: "Live transactions executed against",
    thStage: "Lifecycle Stage",
    thRole: "Role",
    thVerification: "On-Chain Verification",
    thTx: "Transaction",
  },
  es: {
    brandSub: "Protocolo · Cardano",
    preprodChip: "Red Preprod",
    settingsLabel: "Settings",
    settingsSyncing: "Sincronizando",
    settingsPaused: "Pausado",
    settingsLive: "Operativo",
    goOnline: "Motor Go ALCOA+",
    goStandalone: "Modo WebCrypto",
    providerBtn: "Proveedor",
    connectWallet: "Conectar Wallet",
    eyebrow: "TreeTech Ingeniería · Custodia Comercial Programable",
    heroTitle: "Liquidaciones B2B equitativas en Cardano.",
    heroQuote:
      "En la jurisprudencia romana, Aequitas no es el castigo ciego: es la balanza proporcional que impide que una parte domine a la otra. Las pruebas criptográficas de entrega bajo principios ALCOA+ protegen al comprador frente al incumplimiento; un freno de disputa matemáticamente acotado y no encadenable protege el capital de trabajo del proveedor.",
    kpiEscrows: "Custodias Activas",
    kpiValue: "Capital Protegido",
    kpiAlerts: "Alertas IIoT",
    tabDashboard: "Pagos Activos",
    tabBuyer: "Nuevo Tramo (Comprador)",
    tabSupplier: "Atestación de Entrega",
    tabArbitrator: "Arbitraje Neutral",
    tabBusiness: "Pleroma IIoT y Negocio",
    refreshBtn: "Actualizar Red",
    syncingBtn: "Sincronizando…",
    dismiss: "Cerrar",
    close: "Cerrar",
    inspectCardanoscan: "Ver en Cardanoscan Preprod ↗",
    windowElapsed: "Plazo Cumplido",

    // Provider drawer
    drawerTitle: "Configuración de Proveedor Cardano Preprod",
    drawerDesc:
      "Lee VITE_BLOCKFROST_API_KEY o VITE_KOIOS_API_KEY desde .env, o permite ingresar una API key manualmente abajo.",
    drawerProviderLabel: "Proveedor de Red Preprod",
    drawerKeyLabel: "API Key / Token",
    drawerApplyBtn: "Aplicar y Consultar Preprod",
    validatorLabel: "Validador Aequitas",

    // Dashboard tab
    alertPrefix: "Desvío Operativo Pleroma IIoT",
    alertRecommend:
      "Acción sugerida al comprador: activar el Freno Justo único acotado.",
    dashTitle: "Tramos de Liquidación Activos On-Chain",
    dashDescPrefix: "UTxOs reales bloqueados en",
    dashDescSuffix: "sobre Cardano Preprod.",
    newTrancheCta: "+ Nuevo Tramo de Pago",
    emptyTitle: "No hay tramos pendientes bloqueados en este momento.",
    emptyBody1: "Nuestro tramo de prueba verificado en Preprod (",
    emptyBody2:
      ") ya completó su liquidación al proveedor. Creá un nuevo tramo de pago para probar la máquina de estados en vivo con tu wallet conectada.",
    singleHoldConsumed: "Freno Único Consumido (No Encadenable)",
    step1: "01. Fondeado",
    step2: "02. Prueba ALCOA+",
    step3Hold: "03. Freno Justo Activo",
    step3Inspect: "03. Ventana de Revisión",
    step4: "04. Cobro Habilitado",
    metaBuyer: "Credencial Comprador",
    metaSupplier: "Credencial Proveedor",
    metaArbitrator: "Árbitro Neutral",
    youBadge: "Vos",
    deadlineProof: "Límite de Entrega",
    deadlineHold: "Vencimiento del Freno",
    deadlineInspect: "Revisión Restante",
    onChainHash: "Compromiso SHA-256 On-Chain:",
    verifiedAlcoa: "Registro ALCOA+ Verificado",
    btnSubmitProof: "Subir Prueba de Entrega ALCOA+",
    btnReclaim: "Recuperar Capital Vencido (Comprador)",
    btnPause: "Activar 1x Freno Justo Acotado (Comprador)",
    btnArbSupplier: "Árbitro: Liberar al Proveedor",
    btnArbBuyer: "Árbitro: Reembolsar al Comprador",
    btnClaim: "Cobrar Pago Liquidado (Proveedor)",

    // Buyer tab
    buyerTitle: "Crear Tramo de Pago B2B",
    buyerDesc:
      "Bloquea fondos en el validador Plutus V3 de Aequitas, gobernado por Settings de ContractsLibrary (IOG).",
    lblPoRef: "Referencia de Orden de Compra",
    lblAmount: "Monto Principal (tADA)",
    lblBuyerOrg: "Empresa Compradora",
    lblSupplierOrg: "Empresa Proveedora",
    lblSupplierAddr: "Dirección Preprod del Proveedor",
    lblArbAddr: "Dirección Preprod del Árbitro Neutral",
    addrPlaceholder:
      "addr_test1... (si queda vacío usa tu propia wallet para probar los 3 roles fácil)",
    lblProfile: "Perfil de Ventanas y Freno",
    profileDemo:
      "Modo Demo Interactiva (1h límite entrega · 3m revisión · 4m freno justo)",
    profileProd:
      "SLA Comercial Estándar (7d límite entrega · 48h revisión · 7d freno justo)",
    lblSla: "Condiciones de SLA Comercial",
    btnFund: "Firmar y Fondear Tramo en Cardano Preprod",
    invTitle: "Garantías Simétricas del Protocolo",
    invDesc:
      "Verificadas con 20 tests unitarios y anti-exploits en on-chain/validators/aequitas.ak.",
    inv1Title: "Prueba Criptográfica Obligatoria",
    inv1Body:
      "El proveedor no puede retirar fondos mientras proof_hash == None. Si vence delivery_deadline sin evidencia, el comprador recupera el 100% con ReclaimExpired.",
    inv2Title: "Freno Acotado y No Encadenable (Anti-Abuso)",
    inv2Body:
      "Durante la revisión, el comprador puede ejecutar Pause una única vez (pause_used pasa a True para siempre). El rango de validez de la transacción se limita a 15 minutos para impedir inflar fechas futuras.",
    inv3Title: "Desbloqueo Automático al Vencer",
    inv3Body:
      "Si el árbitro no emite laudo antes de pause_until, su autoridad caduca y el proveedor recupera automáticamente el derecho de cobro (Claim).",
    inv4Title: "Compatible con Smart Wallet y DAO",
    inv4Body:
      "Los permisos usan contracts_library/authorization.is_authorized (soportando tanto claves simples como multifirmas / Smart Wallets vía withdraw-0).",

    // Supplier tab
    supTitle: "Sellar Atestación de Entrega ALCOA+",
    supDesc:
      "Calcula un hash canónico SHA-256 de 32 bytes y lo ancla en el Datum inline del UTxO mediante SubmitProof.",
    lblTargetTranche: "Tramo Fondeado (Esperando Prueba)",
    selectTranchePlaceholder: "-- Seleccioná un UTxO fondeado --",
    lblOperatorId: "ID de Operador / Nodo Edge (Atribuible)",
    lblEquipSource: "Equipo / Fuente de Datos",
    lblSummary: "Resumen de Cumplimiento y Remito (Legible)",
    btnHashOnly: "Solo Calcular SHA-256",
    btnSealAnchor: "Sellar y Anclar Prueba en Cardano Preprod",
    inspTitle: "Inspector de Digest Canónico",
    inspDesc:
      "La telemetría de alta velocidad queda off-chain sin pagar comisiones por lectura; Cardano ancla el compromiso de 32 bytes que gobierna el dinero.",
    lblCommitment: "Compromiso SHA-256 (32 Bytes)",
    lblCanonicalJson: "Payload JSON Canónico ALCOA+",
    inspEmpty:
      "Calculá o enviá una atestación para inspeccionar el JSON determinístico y su hash de 256 bits.",

    // Arbitrator tab
    arbTitle: "Cola de Arbitraje Neutral",
    arbDesc:
      "Resolución no custodial: el validador restringe al árbitro estrictamente a tx_upper < pause_until y obliga a pagar directo al Comprador o al Proveedor (jamás puede desviar fondos a sí mismo).",
    arbEmpty:
      "No hay tramos de pago bajo freno de disputa activo en este momento.",
    disputedPrincipal: "Capital en Disputa:",
    windowClosesIn: "La Ventana Cierra En:",
    anchoredProof: "Hash de Prueba Anclado:",
    btnReleaseSupplier: "Liberar Pago al Proveedor",
    btnRefundBuyer: "Reembolsar Capital al Comprador",

    // Business & Pleroma tab
    pleromaTitle: "Integración Webhook con Pleroma IIoT",
    pleromaDesc:
      "Conecta plataformas de monitoreo industrial (como Pleroma de TreeTech) con la API SaaS en Go (POST /api/webhooks/pleroma) para que un desvío de SLA marque la orden para freno preventivo.",
    lblMonitoredOrder: "Orden de Compra Monitoreada",
    lblExcursionEvent: "Evento de Desvío Operativo",
    btnSimWebhook: "Simular Webhook de Alerta Pleroma",
    revTitle: "Modelo de Ingresos SaaS B2B",
    revDesc:
      "Ataca brechas medidas por AlphaGrowth en Cardano DeFi: Business Smart Accounts (50.0/100) y Treasury (43.8/100).",
    thPlan: "Plan",
    thSub: "Suscripción",
    thScope: "Alcance Operativo",
    plan1Scope: "Hasta 5 flujos de proveedores + sellado SHA-256 ALCOA+",
    plan2Scope: "30 flujos activos + Smart Wallet M-de-N + API REST en Go",
    plan3Scope: "Flujos ilimitados + webhooks automáticos con Pleroma IIoT",
    unitEcon:
      "Unit Economics: Con solo 15 PyMEs en Operations Pro se generan ~USD 3,000 MRR (USD 36k ARR) sobre infraestructura no custodial liviana, más un micro-fee opcional de 20 bps (0.2%) en liquidaciones industriales de gran volumen.",
    auditTitle: "Despliegue y Trazabilidad Verificada en Cardano Preprod",
    auditDescPrefix: "Transacciones reales ejecutadas contra",
    thStage: "Etapa del Ciclo",
    thRole: "Actor",
    thVerification: "Verificación On-Chain",
    thTx: "Transacción",
  },
} as const;

export function getStatusBadge(
  status: TrancheStatus,
  lang: Lang,
): { cls: string; label: string } {
  if (lang === "es") {
    switch (status) {
      case "READY_TO_CLAIM":
        return { cls: "badge ok", label: "Listo para Cobrar" };
      case "PAUSE_EXPIRED_CLAIMABLE":
        return { cls: "badge ok", label: "Freno Vencido · Cobrable" };
      case "PAUSED_DISPUTE":
        return { cls: "badge err", label: "Freno Justo Activo" };
      case "EXPIRED_UNPROVEN":
        return { cls: "badge err", label: "Plazo Vencido · Reclamable" };
      case "IN_REVIEW":
        return { cls: "badge warn", label: "En Ventana de Revisión" };
      default:
        return { cls: "badge info", label: "Esperando Prueba de Entrega" };
    }
  }
  switch (status) {
    case "READY_TO_CLAIM":
      return { cls: "badge ok", label: "Ready to Settle" };
    case "PAUSE_EXPIRED_CLAIMABLE":
      return { cls: "badge ok", label: "Hold Expired · Claimable" };
    case "PAUSED_DISPUTE":
      return { cls: "badge err", label: "Bounded Hold Active" };
    case "EXPIRED_UNPROVEN":
      return { cls: "badge err", label: "Deadline Missed · Reclaimable" };
    case "IN_REVIEW":
      return { cls: "badge warn", label: "Buyer Inspection Window" };
    default:
      return { cls: "badge info", label: "Awaiting Delivery Proof" };
  }
}

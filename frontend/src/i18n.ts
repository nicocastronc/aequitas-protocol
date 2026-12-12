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
    goOnline: "Go SaaS API",
    goStandalone: "WebCrypto Mode",
    providerBtn: "Provider",
    connectWallet: "Connect Wallet",
    eyebrow: "TreeTech Engineering · Programmable Commercial Custody",
    heroTitle: "Equitable B2B settlements on Cardano.",
    heroQuote:
      "In plain terms: funds are reserved upfront, released when delivery is proven, and neither side can freeze them forever. Inspired by Roman Aequitas — proportional balance rather than unilateral power — SHA-256 delivery commitments protect the buyer, while a single, auto-expiring hold protects the supplier.",
    kpiEscrows: "Active Escrows",
    kpiValue: "Protected Value",
    kpiAlerts: "Incident Flags",
    tabDashboard: "Active Settlements",
    tabBuyer: "New Payment Tranche",
    tabSupplier: "Delivery Proof",
    tabArbitrator: "Arbitration",
    tabBusiness: "Webhooks & Economics",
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
    alertPrefix: "Operational Incident Flagged",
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
    step2: "02. SHA-256 Proof Anchored",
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
    verifiedRecord: "Matched Off-Chain Evidence Record",
    btnSubmitProof: "Anchor SHA-256 Delivery Proof",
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
    lblSla: "Commercial Deliverable & SLA Terms",
    btnFund: "Sign & Fund Tranche on Cardano Preprod",
    invTitle: "Symmetric Protocol Invariants",
    invDesc:
      "Enforced on-chain in Plutus V3 and verified across 37 unit & exploit-defense tests in Aiken.",
    inv1Title: "Timestamped 32-Byte Delivery Commitment",
    inv1Body:
      "The supplier cannot withdraw principal while proof_hash == None. If delivery_deadline passes without an anchored 32-byte digest, the buyer recovers 100% via ReclaimExpired.",
    inv2Title: "Bounded, Non-Chainable Hold (Anti-Griefing)",
    inv2Body:
      "During inspection, the buyer may invoke Pause exactly once (pause_used flips permanently to True, hard-capped at 30 days on-chain). Transaction validity spans are capped at 15 minutes so future deadlines cannot be artificially stretched.",
    inv3Title: "Automatic Expiry Fallback",
    inv3Body:
      "If no arbitration ruling occurs before pause_until, arbitrator authority expires and the supplier regains unilateral Claim rights.",
    inv4Title: "Smart Wallet & DAO Compatibility",
    inv4Body:
      "Actor permissions compose natively with contracts_library/authorization.is_authorized (key signatures and script withdraw-0).",

    // Supplier tab
    supTitle: "Seal & Anchor Delivery Evidence (SHA-256)",
    supDesc:
      "Canonicalizes commercial delivery metadata into a deterministic 32-byte SHA-256 digest and anchors it into the tranche UTxO inline datum via SubmitProof.",
    lblTargetTranche: "Target Funded Tranche (Awaiting Proof)",
    selectTranchePlaceholder: "-- Select funded tranche UTxO --",
    lblOperatorId: "Author / Signatory / Node ID",
    lblEquipSource: "Document or System Source",
    lblSummary: "Delivery Receipt / Milestone Summary",
    lblFileDrop: "Attach Invoice, Signed Receipt, or Report (Hashed Locally — Never Uploaded)",
    fileDropHint: "Select any PDF, image, or CSV to auto-compute its SHA-256 fingerprint locally in your browser",
    fileHashedMsg: "Local file SHA-256 fingerprint attached:",
    btnHashOnly: "Compute SHA-256 Only",
    btnSealAnchor: "Seal & Anchor Proof on Cardano Preprod",
    inspTitle: "Canonical SHA-256 Commitment Inspector",
    inspDesc:
      "Documents and operational logs stay off-chain for privacy and zero bloat; Cardano anchors the immutable 32-byte SHA-256 fingerprint that unlocks settlement.",
    lblCommitment: "32-Byte SHA-256 Commitment",
    lblCanonicalJson: "Canonical JSON Evidence Record",
    inspEmpty:
      "Compute or submit a delivery proof to inspect the deterministic JSON structure and its 256-bit SHA-256 digest.",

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

    // Business & Webhook tab
    pleromaTitle: "External Incident Webhook Receiver",
    pleromaDesc:
      "Exposes POST /api/webhooks/pleroma on the Go SaaS API so external monitoring systems or QA pipelines can flag an active purchase order for buyer review before settlement unlocks.",
    lblMonitoredOrder: "Monitored Purchase Order Reference",
    lblExcursionEvent: "Incident / SLA Deviation Payload",
    btnSimWebhook: "Simulate Incoming Incident Webhook",
    revTitle: "B2B SaaS Revenue Model (Open Protocol + Paid Workspace)",
    revDesc:
      "The core Plutus V3 validator is open and non-custodial (0% on-chain take); revenue comes from B2B SaaS subscriptions for the operational workspace, Go API, and enterprise integrations.",
    thPlan: "Tier",
    thSub: "Pricing",
    thScope: "Operational Scope",
    plan1Name: "Open Protocol (Direct Wallet)",
    plan1Price: "$0 / mo",
    plan1Scope: "Connect any CIP-30 wallet directly to the open Preprod/Mainnet validator for individual milestones",
    plan2Name: "Operations Pro (B2B SME)",
    plan2Price: "$149 / mo",
    plan2Scope: "Multi-supplier dashboard, offline PDF SHA-256 verification ledger, alerts & Go REST API",
    plan3Name: "Enterprise & IIoT",
    plan3Price: "$499 / mo · Custom",
    plan3Scope: "Unlimited supplier streams, dedicated arbitrator workflows, ERP connectors & external IIoT webhooks",
    unitEcon:
      "Why SaaS-First Works: Open protocol access drives zero-friction adoption, while recurring B2B subscriptions cover cloud operations with under 5 SME clients (20 Pro SMEs ≈ $3,000 MRR / $36k ARR).",
    auditTitle: "Verified Cardano Preprod Deployment & Audit Trail",
    auditDescPrefix: "Live transactions executed against",
    thStage: "Lifecycle Stage",
    thRole: "Role",
    thVerification: "On-Chain Verification",
    thTx: "Transaction",

    // --- EDITORIAL BELOW-THE-FOLD LANDING ---
    landingFlowEyebrow: "Protocol Mechanics",
    landingFlowTitle: "How the symmetric settlement scale operates",
    landingFlowSub:
      "Four deterministic stages separating off-chain commercial documentation from on-chain financial enforcement.",
    flow1Num: "01",
    flow1Title: "Commercial Lock",
    flow1Body:
      "The buyer funds a tranche on Cardano specifying the supplier, a pre-agreed neutral arbitrator, delivery deadline, inspection window, and maximum hold duration.",
    flow2Num: "02",
    flow2Title: "SHA-256 Proof Anchor",
    flow2Body:
      "Before deadline, the supplier anchors a 32-byte SHA-256 fingerprint of the delivery receipt or batch report. If no proof arrives, the buyer reclaims 100%.",
    flow3Num: "03",
    flow3Title: "Single Bounded Hold",
    flow3Body:
      "During inspection, the buyer can freeze settlement once if defects or alerts arise. On-chain rules cap the duration and forbid chaining a second hold.",
    flow4Num: "04",
    flow4Title: "Equitable Finality",
    flow4Body:
      "Either the arbitrator settles the dispute within the active window, or the hold expires automatically and the supplier claims payment unilaterally.",

    landingUseEyebrow: "Real-World Applications",
    landingUseTitle: "Built for commercial operations where blind vesting fails",
    use1Tag: "B2B Supply & Manufacturing",
    use1Title: "Milestone Vendor Procurement",
    use1Body:
      "Industrial buyers lock staged supplier payments against signed delivery notes, factory QA certificates, and customs clearance hashes without relying on slow manual bank escrows.",
    use2Tag: "Cross-Border Engineering",
    use2Title: "International Technical & Software Contracts",
    use2Body:
      "Agencies and engineering studios receive on-chain assurance that locked client funds cannot be frozen indefinitely after deliverable hashes are anchored.",
    use3Tag: "External IIoT Integration",
    use3Title: "Cold-Chain & Monitored Logistics",
    use3Body:
      "When paired with external industrial historians designed around ALCOA+ principles (such as TreeTech's Pleroma), threshold excursions can flag an order via webhook before funds unlock.",
    use4Tag: "Cardano Native Governance",
    use4Title: "DAO & Smart Wallet Vendor Operations",
    use4Body:
      "Composes natively with IOG ContractsLibrary Smart Wallets and DAOs so on-chain treasuries can pay real-world contractors with enforceable accountability.",

    scopeEyebrow: "Engineering Transparency",
    scopeTitle: "What Aequitas is — and what it is not",
    scopeIsTitle: "What Aequitas Is",
    scopeIs1:
      "A non-custodial Plutus V3 settlement validator enforcing symmetric deadlines, single-use dispute holds, and direct two-party arbitration payouts.",
    scopeIs2:
      "A deterministic SHA-256 commitment layer linking off-chain commercial records or external telemetry digests to Cardano UTxOs.",
    scopeIs3:
      "A composable B2B SaaS workflow built cleanly on cardano-init and IOG's ContractsLibrary (Settings + pluggable Credential authorization).",
    scopeNotTitle: "What Aequitas Is Not",
    scopeNot1:
      "Not a physical oracle claiming that a web form alone certifies real-world quality or regulatory compliance (such as GxP / ALCOA+) without an audited edge source.",
    scopeNot2:
      "Not an unilateral buyer freeze button: the validator mathematically prevents extending, repeating, or chaining holds to trap supplier liquidity.",
    scopeNot3:
      "Not a custodian of funds: neither the Go SaaS API nor the neutral arbitrator can ever route locked ADA anywhere except the contractual Buyer or Supplier.",

    footerLine:
      "Aequitas Protocol · Engineered by TreeTech (Bahía Blanca, Argentina) for the Cardano DevX Hackathon 2026.",
  },

  es: {
    brandSub: "Protocolo · Cardano",
    preprodChip: "Red Preprod",
    settingsLabel: "Settings",
    settingsSyncing: "Sincronizando",
    settingsPaused: "Pausado",
    settingsLive: "Operativo",
    goOnline: "API SaaS Go",
    goStandalone: "Modo WebCrypto",
    providerBtn: "Proveedor",
    connectWallet: "Conectar Wallet",
    eyebrow: "TreeTech Ingeniería · Custodia Comercial Programable",
    heroTitle: "Liquidaciones B2B equitativas en Cardano.",
    heroQuote:
      "En simple: el dinero queda reservado desde el inicio, se libera al demostrar la entrega, y ninguna de las dos partes puede congelarlo para siempre. Inspirado en la Aequitas romana — equilibrio proporcional frente al poder unilateral — la prueba SHA-256 protege al comprador y el freno único con vencimiento automático protege al proveedor.",
    kpiEscrows: "Custodias Activas",
    kpiValue: "Capital Protegido",
    kpiAlerts: "Alertas Activas",
    tabDashboard: "Pagos Activos",
    tabBuyer: "Nuevo Tramo (Comprador)",
    tabSupplier: "Prueba de Entrega",
    tabArbitrator: "Arbitraje Neutral",
    tabBusiness: "Webhooks y Negocio",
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
    alertPrefix: "Incidente Operativo Reportado",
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
    step2: "02. Hash SHA-256 Anclado",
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
    verifiedRecord: "Evidencia Off-Chain Vinculada",
    btnSubmitProof: "Anclar Prueba SHA-256 de Entrega",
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
    lblSla: "Entregable y Condiciones de SLA",
    btnFund: "Firmar y Fondear Tramo en Cardano Preprod",
    invTitle: "Garantías Simétricas del Protocolo",
    invDesc:
      "Ejecutadas on-chain en Plutus V3 y verificadas con 37 tests unitarios y anti-exploits en Aiken.",
    inv1Title: "Compromiso de Entrega con Sello de Tiempo (SHA-256)",
    inv1Body:
      "El proveedor no puede retirar fondos mientras proof_hash == None. Si vence delivery_deadline sin anclar un hash de 32 bytes, el comprador recupera el 100% con ReclaimExpired.",
    inv2Title: "Freno Acotado y No Encadenable (Anti-Abuso)",
    inv2Body:
      "Durante la revisión, el comprador puede ejecutar Pause una única vez (pause_used pasa a True para siempre, con tope duro compilado de 30 días). El rango de validez de la transacción se limita a 15 minutos para impedir estirar plazos.",
    inv3Title: "Desbloqueo Automático al Vencer",
    inv3Body:
      "Si el árbitro no resuelve antes de pause_until, su autoridad caduca y el proveedor recupera automáticamente el derecho de cobro (Claim).",
    inv4Title: "Compatible con Smart Wallet y DAO",
    inv4Body:
      "Los permisos usan contracts_library/authorization.is_authorized (soportando tanto claves simples como multifirmas / Smart Wallets vía withdraw-0).",

    // Supplier tab
    supTitle: "Sellar y Anclar Evidencia de Entrega (SHA-256)",
    supDesc:
      "Estructura la evidencia comercial en un JSON canónico, calcula su huella SHA-256 de 32 bytes y la ancla en el Datum inline del UTxO mediante SubmitProof.",
    lblTargetTranche: "Tramo Fondeado (Esperando Prueba)",
    selectTranchePlaceholder: "-- Seleccioná un UTxO fondeado --",
    lblOperatorId: "Autor / Firmante / ID de Origen",
    lblEquipSource: "Documento o Sistema de Origen",
    lblSummary: "Resumen de Remito / Entregable",
    lblFileDrop: "Adjuntar Factura, Remito Firmado o Reporte (Se procesa local — No sube a internet)",
    fileDropHint: "Elegí cualquier PDF, foto o CSV para calcular su huella SHA-256 directo en tu navegador",
    fileHashedMsg: "Huella SHA-256 del archivo adjuntada:",
    btnHashOnly: "Solo Calcular SHA-256",
    btnSealAnchor: "Sellar y Anclar Prueba en Cardano Preprod",
    inspTitle: "Inspector de Compromiso SHA-256",
    inspDesc:
      "Los documentos y registros quedan off-chain por privacidad y eficiencia; Cardano ancla únicamente la huella inmutable de 32 bytes que habilita la liquidación.",
    lblCommitment: "Huella SHA-256 (32 Bytes)",
    lblCanonicalJson: "Registro JSON Canónico de Evidencia",
    inspEmpty:
      "Calculá o enviá una prueba de entrega para inspeccionar el JSON determinístico y su digest SHA-256 de 256 bits.",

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

    // Business & Webhook tab
    pleromaTitle: "Receptor Webhook de Incidentes Externos",
    pleromaDesc:
      "Expone POST /api/webhooks/pleroma en la API SaaS en Go para que sistemas externos de monitoreo o control de calidad marquen una orden activa antes de que se libere el pago.",
    lblMonitoredOrder: "Orden de Compra Monitoreada",
    lblExcursionEvent: "Detalle del Incidente / Desvío de SLA",
    btnSimWebhook: "Simular Webhook de Incidente Externo",
    revTitle: "Modelo de Ingresos SaaS B2B (Protocolo Abierto + Plataforma)",
    revDesc:
      "El validador Plutus V3 es abierto y no custodial (0% de retención on-chain); los ingresos provienen de suscripciones SaaS por el panel operativo, la API en Go e integraciones empresariales.",
    thPlan: "Nivel",
    thSub: "Esquema",
    thScope: "Alcance Operativo",
    plan1Name: "Protocolo Abierto (Wallet Directa)",
    plan1Price: "$0 / mes",
    plan1Scope: "Conexión directa con cualquier wallet CIP-30 al validador abierto para hitos individuales",
    plan2Name: "Operations Pro (PyME B2B)",
    plan2Price: "$149 / mes",
    plan2Scope: "Panel multi-proveedor, verificación local de PDF por SHA-256, alertas y API REST en Go",
    plan3Name: "Enterprise & IIoT",
    plan3Price: "$499 / mes · A medida",
    plan3Scope: "Flujos ilimitados, arbitraje dedicado, conectores ERP y webhooks con monitoreo IIoT externo",
    unitEcon:
      "Por qué cierra el modelo SaaS: El acceso abierto al protocolo elimina la fricción de adopción, y las suscripciones B2B cubren la nube con menos de 5 PyMEs (20 PyMEs Pro ≈ USD 3,000 MRR / USD 36k ARR).",
    auditTitle: "Despliegue y Trazabilidad Verificada en Cardano Preprod",
    auditDescPrefix: "Transacciones reales ejecutadas contra",
    thStage: "Etapa del Ciclo",
    thRole: "Actor",
    thVerification: "Verificación On-Chain",
    thTx: "Transacción",

    // --- EDITORIAL BELOW-THE-FOLD LANDING ---
    landingFlowEyebrow: "Mecánica del Protocolo",
    landingFlowTitle: "Cómo opera la balanza de liquidación simétrica",
    landingFlowSub:
      "Cuatro etapas determinísticas que separan la documentación comercial off-chain de la ejecución financiera on-chain.",
    flow1Num: "01",
    flow1Title: "Custodia Comercial",
    flow1Body:
      "El comprador fondea un tramo en Cardano definiendo proveedor, árbitro neutral preacordado, fecha límite de entrega, ventana de revisión y duración máxima del freno.",
    flow2Num: "02",
    flow2Title: "Anclaje SHA-256",
    flow2Body:
      "Antes del vencimiento, el proveedor ancla la huella SHA-256 de 32 bytes del remito, factura o reporte de lote. Si no entrega evidencia, el comprador recupera el 100%.",
    flow3Num: "03",
    flow3Title: "Freno Único Acotado",
    flow3Body:
      "Durante la revisión, el comprador puede pausar el desembolso una sola vez ante defectos o alertas. El contrato limita su duración y prohíbe encadenar pausas.",
    flow4Num: "04",
    flow4Title: "Liquidación Equitativa",
    flow4Body:
      "O bien el árbitro resuelve la disputa dentro de la ventana activa, o el freno caduca solo y el proveedor cobra directamente sin depender del comprador.",

    landingUseEyebrow: "Casos de Uso Reales",
    landingUseTitle: "Diseñado para operaciones B2B donde el vesting ciego falla",
    use1Tag: "Industria y Manufactura",
    use1Title: "Compras a Proveedores por Hitos",
    use1Body:
      "Empresas industriales programan pagos por tramos contra remitos firmados, certificados de calidad y despachos sin depender de fideicomisos bancarios lentos ni pagos manuales.",
    use2Tag: "Servicios e Ingeniería B2B",
    use2Title: "Contratos Técnicos y Software Internacional",
    use2Body:
      "Estudios de ingeniería y contratistas obtienen garantía on-chain de que los fondos del cliente están disponibles y no pueden ser congelados indefinidamente tras entregar.",
    use3Tag: "Integración con Monitoreo IIoT",
    use3Title: "Cadena de Frío y Logística Monitoreada",
    use3Body:
      "Al conectarse por API/webhook con historiadores industriales externos diseñados según principios ALCOA+ (como Pleroma de TreeTech), un desvío físico alerta al comprador antes del desbloqueo.",
    use4Tag: "Gobernanza Nativa en Cardano",
    use4Title: "Proveedores de DAOs y Smart Wallets",
    use4Body:
      "Se compone nativamente con Smart Wallets y DAOs de ContractsLibrary (IOG) para que tesorerías on-chain contraten proveedores reales con rendición de cuentas.",

    scopeEyebrow: "Transparencia de Ingeniería",
    scopeTitle: "Qué es Aequitas — y qué NO es",
    scopeIsTitle: "Qué SÍ es Aequitas",
    scopeIs1:
      "Un validador Plutus V3 no custodial que ejecuta plazos simétricos, frenos de disputa de un solo uso y pagos arbitrales directos entre partes.",
    scopeIs2:
      "Una capa determinística de compromisos SHA-256 que vincula documentos comerciales o resúmenes de sistemas externos con UTxOs de Cardano.",
    scopeIs3:
      "Un flujo SaaS B2B componible construido sobre cardano-init y ContractsLibrary de IOG (Settings + autorización pluggable por Credential).",
    scopeNotTitle: "Qué NO es Aequitas",
    scopeNot1:
      "No es un oráculo mágico ni pretende que cargar un formulario web certifique por sí solo calidad física o cumplimiento regulatorio (como ALCOA+) sin una fuente auditada en origen.",
    scopeNot2:
      "No es un botón de pausa unilateral e infinito: el contrato impide matemáticamente repetir, estirar o encadenar frenos para retener la liquidez del proveedor.",
    scopeNot3:
      "No es un custodio intermediario: ni el backend SaaS en Go ni el árbitro pueden desviar jamás los fondos bloqueados hacia otra dirección que no sea Comprador o Proveedor.",

    footerLine:
      "Aequitas Protocol · Ingeniería por TreeTech (Bahía Blanca, Argentina) para el Cardano DevX Hackathon 2026.",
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
        return { cls: "badge info", label: "Esperando Prueba SHA-256" };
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
      return { cls: "badge info", label: "Awaiting SHA-256 Proof" };
  }
}

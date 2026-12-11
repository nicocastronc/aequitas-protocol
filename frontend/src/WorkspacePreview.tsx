import { useState } from "react";
import type { Lang } from "./i18n";

export function WorkspacePreview({
  lang,
  adaUsdRate = null,
}: {
  lang: Lang;
  adaUsdRate?: number | null;
}) {
  const [slide, setSlide] = useState<0 | 1 | 2>(0);
  const es = lang === "es";
  const fmtUsd = (ada: number) =>
    adaUsdRate === null
      ? "—"
      : `≈ $${(ada * adaUsdRate).toLocaleString("en-US", {
          minimumFractionDigits: 0,
          maximumFractionDigits: 0,
        })} USD`;

  const tabs = es
    ? [
        "1. Vista Tesorería Multi-Proveedor",
        "2. Sellado Local de Remito / Factura PDF",
        "3. Freno Justo y Resolución 2-de-3",
      ]
    : [
        "1. Multi-Supplier Corporate Treasury",
        "2. Zero-Upload PDF Receipt Hashing",
        "3. Bounded Fair-Hold & 2-of-3 Resolution",
      ];

  return (
    <section className="landing-band subtle">
      <div className="landing-inner">
        <div className="section-head">
          <div className="eyebrow">
            {es ? "Vista Interna del Producto" : "Inside the Platform"}
          </div>
          <h2>
            {es
              ? "Cómo se ve una operación B2B real corriendo por dentro"
              : "How a live B2B company account looks in production"}
          </h2>
          <p>
            {es
              ? "Explorá las tres pantallas clave que ven el área de finanzas, el proveedor y el mediador durante el ciclo de vida de una orden."
              : "Explore the three core operational views seen by corporate finance teams, suppliers, and mediators across an order's lifecycle."}
          </p>
        </div>

        {/* SLIDE SELECTOR PILLS */}
        <div className="preview-switcher">
          {tabs.map((label, idx) => (
            <button
              key={label}
              type="button"
              className={`preview-pill ${slide === idx ? "active" : ""}`}
              onClick={() => setSlide(idx as 0 | 1 | 2)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* MOCK BROWSER / APPLICATION FRAME */}
        <div className="browser-frame">
          <div className="browser-chrome">
            <div className="chrome-dots">
              <span />
              <span />
              <span />
            </div>
            <div className="chrome-url">
              app.aequitas.treetech.ar ·{" "}
              {es
                ? "Cuenta Corporativa: Austral Manufacturing S.A."
                : "Corporate Account: Austral Manufacturing S.A."}
            </div>
            <div className="chrome-badge">
              {es
                ? "Vista Previa · Datos Ilustrativos"
                : "Product Preview · Illustrative"}
            </div>
          </div>

          <div className="browser-body">
            {slide === 0 && (
              <div>
                <div className="pv-summary-row">
                  <div className="pv-stat">
                    <span>
                      {es ? "Órdenes en Custodia" : "Active Supplier Escrows"}
                    </span>
                    <strong>3 {es ? "Contratos" : "Contracts"}</strong>
                  </div>
                  <div className="pv-stat">
                    <span>
                      {es ? "Capital Reservado" : "Total Reserved Capital"}
                    </span>
                    <strong>35,300 ADA</strong>
                    <span className="usd-sub">{fmtUsd(35300)}</span>
                  </div>
                  <div className="pv-stat">
                    <span>
                      {es ? "En Revisión / Freno" : "Under Active Hold"}
                    </span>
                    <strong style={{ color: "#b91c1c" }}>
                      1 {es ? "Orden (Pleroma)" : "Order (Pleroma)"}
                    </strong>
                  </div>
                </div>

                <div className="pv-rows">
                  <div className="pv-row">
                    <div>
                      <div className="pv-row-title">
                        <strong>PO-2026-104 · Precision Valves SRL</strong>
                        <span className="badge ok">
                          {es ? "Listo para Cobrar" : "Ready to Settle"}
                        </span>
                      </div>
                      <div className="pv-row-sub">
                        {es
                          ? "Lote 120 válvulas inox · Remito_104.pdf verificado (SHA-256: 8f9c21…e41b) · Revisión cumplida sin reclamos"
                          : "120 stainless valves · DeliveryNote_104.pdf verified (SHA-256: 8f9c21…e41b) · Inspection passed"}
                      </div>
                    </div>
                    <div className="pv-row-amt">
                      12,500 ADA
                      <div className="usd-sub" style={{ textAlign: "right" }}>
                        {fmtUsd(12500)}
                      </div>
                    </div>
                  </div>

                  <div className="pv-row">
                    <div>
                      <div className="pv-row-title">
                        <strong>PO-2026-108 · Southern Go Studio</strong>
                        <span className="badge warn">
                          {es
                            ? "Ventana de Revisión (31h 14m)"
                            : "Inspection Window (31h 14m)"}
                        </span>
                      </div>
                      <div className="pv-row-sub">
                        {es
                          ? "Hito 2 Backend API · Release_v1.2_Signed.pdf anclado · El cliente revisa antes del desbloqueo automático"
                          : "Milestone 2 Backend API · Release_v1.2_Signed.pdf anchored · Client inspecting before auto-unlock"}
                      </div>
                    </div>
                    <div className="pv-row-amt">
                      4,800 ADA
                      <div className="usd-sub" style={{ textAlign: "right" }}>
                        {fmtUsd(4800)}
                      </div>
                    </div>
                  </div>

                  <div className="pv-row alert">
                    <div>
                      <div className="pv-row-title">
                        <strong>PO-2026-112 · Andes CryoLogistics</strong>
                        <span className="badge err">
                          {es
                            ? "Freno Justo Activo (Vence en 4d 18h)"
                            : "Bounded Hold Active (Expires in 4d 18h)"}
                        </span>
                      </div>
                      <div className="pv-row-sub">
                        {es
                          ? "Webhook externo reportó desvío térmico +11.4°C · Freno único activado (pause_used = true)"
                          : "External webhook reported +11.4°C thermal excursion · Single hold triggered (pause_used = true)"}
                      </div>
                    </div>
                    <div className="pv-row-amt">
                      18,000 ADA
                      <div className="usd-sub" style={{ textAlign: "right" }}>
                        {fmtUsd(18000)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {slide === 1 && (
              <div className="pv-pipeline">
                <div className="pv-pipe-step">
                  <div className="pv-pipe-tag">
                    {es ? "PASO A · EN TU NAVEGADOR" : "STEP A · IN BROWSER"}
                  </div>
                  <h4>
                    {es
                      ? "Archivo Privado del Proveedor"
                      : "Supplier's Private Document"}
                  </h4>
                  <div className="pv-file-chip">
                    PDF · Remito_Firmado_PO108.pdf (418 KB)
                  </div>
                  <p>
                    {es
                      ? "El PDF real contiene precios y datos confidenciales: jamás se sube a la blockchain pública."
                      : "The raw PDF holds confidential commercial data and is never uploaded to the public blockchain."}
                  </p>
                </div>

                <div className="pv-pipe-arrow">→</div>

                <div className="pv-pipe-step">
                  <div className="pv-pipe-tag">
                    {es ? "PASO B · HUELLA 256-BIT" : "STEP B · 256-BIT DIGEST"}
                  </div>
                  <h4>
                    {es
                      ? "Huella Criptográfica SHA-256"
                      : "SHA-256 Cryptographic Fingerprint"}
                  </h4>
                  <div className="pv-hash-chip mono">
                    c69a30b52448ec904a01…e6a237a73
                  </div>
                  <p>
                    {es
                      ? "Si alguien modifica una sola coma del PDF original, el hash cambia por completo."
                      : "Modifying even a single byte of the original PDF produces a completely different hash."}
                  </p>
                </div>

                <div className="pv-pipe-arrow">→</div>

                <div className="pv-pipe-step highlight">
                  <div className="pv-pipe-tag">
                    {es ? "PASO C · CARDANO PLUTUS V3" : "STEP C · PLUTUS V3"}
                  </div>
                  <h4>
                    {es
                      ? "Anclaje en UTxO & Reloj de Cobro"
                      : "UTxO Datum Anchor & Unlock Timer"}
                  </h4>
                  <div className="pv-file-chip ok">
                    SubmitProof ✓ · Unlock: 48h 00m
                  </div>
                  <p>
                    {es
                      ? "Cardano registra los 32 bytes con fee mínimo y arranca la cuenta regresiva hacia el cobro del proveedor."
                      : "Cardano stores only the 32-byte commitment at minimal fee and starts the countdown toward payout."}
                  </p>
                </div>
              </div>
            )}

            {slide === 2 && (
              <div className="pv-dispute-grid">
                <div className="pv-dispute-card">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 8,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "baseline",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <strong>PO-2026-112 · 18,000 ADA</strong>
                      <span className="usd-sub">{fmtUsd(18000)}</span>
                    </div>
                    <span className="badge warn">
                      {es
                        ? "Candado Anti-Abuso: pause_used = true"
                        : "Anti-Griefing Lock: pause_used = true"}
                    </span>
                  </div>

                  <div className="pv-progress-wrap">
                    <div className="pv-progress-labels">
                      <span>
                        {es
                          ? "Ventana de resolución restante: 4 días 18 hs"
                          : "Resolution window remaining: 4 days 18 hrs"}
                      </span>
                      <span>
                        {es ? "Máximo fijo: 7 días" : "Hard cap: 7 days"}
                      </span>
                    </div>
                    <div className="pv-progress-bar">
                      <div style={{ width: "68%" }} />
                    </div>
                  </div>

                  <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                    {es
                      ? "¿Qué pasa si el comprador frenó el pago de mala fe y desaparece? Cuando la barra llega a cero, el contrato desbloquea los 18,000 ADA al proveedor automáticamente. El comprador tiene prohibido por código volver a pausar."
                      : "What if the buyer paused in bad faith and stalls? When the timer reaches zero, the validator automatically restores unilateral Claim rights to the supplier. A second pause is rejected on-chain."}
                  </p>
                </div>

                <div className="pv-dispute-card">
                  <h4 style={{ margin: "0 0 8px", color: "var(--navy-950)" }}>
                    {es
                      ? "Resolución No Custodial (2-de-3 / Perito)"
                      : "Non-Custodial Resolution (2-of-3 / Auditor)"}
                  </h4>
                  <p
                    style={{
                      margin: "0 0 12px",
                      fontSize: 13,
                      color: "var(--text-secondary)",
                    }}
                  >
                    {es
                      ? "Durante esos 7 días, Comprador + Proveedor pueden acordar juntos (2 de 3 en Smart Wallet) sin terceros, o interviene el auditor técnico designado en la orden."
                      : "Within those 7 days, Buyer + Supplier can co-sign a 2-of-3 Smart Wallet settlement directly, or the pre-agreed technical auditor casts the tie-breaking signature."}
                  </p>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <span className="badge ok">
                      {es
                        ? `Opción 1: Liberar 18,000 ADA (${fmtUsd(18000)}) al Proveedor`
                        : `Option 1: Release 18,000 ADA (${fmtUsd(18000)}) to Supplier`}
                    </span>
                    <span className="badge err">
                      {es
                        ? `Opción 2: Reembolsar 18,000 ADA (${fmtUsd(18000)}) al Comprador`
                        : `Option 2: Refund 18,000 ADA (${fmtUsd(18000)}) to Buyer`}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

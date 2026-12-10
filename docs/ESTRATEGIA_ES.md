# Aequitas Protocol — Estrategia de Negocio, Arquitectura Técnica y Roadmap

> Documento interno de trabajo para el **Cardano DevX Hackathon 2026** (10–13 Dic · Hacking Phase | 14–15 Dic · Business Phase).
> Línea conceptual: **TreeTech** → **Pleroma** (integridad y plenitud operativa IIoT / ALCOA+) → **Aequitas** (la balanza romana de equidad simétrica en la liquidación financiera).

---

## 1. Identidad y Concepto en 1 Frase
* **Qué significa Aequitas:** Personificación romana de la equidad, la proporcionalidad y el trato justo entre partes (la balanza que equilibra, no el castigo ciego).
* **En 1 frase:** **Aequitas Protocol** es una plataforma SaaS B2B y protocolo en Cardano para **pagos programables a proveedores con "Freno Justo"**: permite automatizar pagos por tramos y pausar un desembolso ante un incidente operativo, con la **garantía matemática en Aiken** de que la pausa vence sola (ej. 7 días) y no puede encadenarse, mientras protege al comprador exigiendo prueba criptográfica previa de entrega y arbitraje neutral dentro de la ventana.

---

## 2. Análisis de Negocio (Para la Business Phase)

### El Problema Real (Asimetría en pagos B2B)
1. **Miedo del Comprador (Empresa):** Si programa un pago automático o *vesting* en blockchain y el proveedor incumple (no entrega o entrega un lote defectuoso), el dinero sale igual y es irrecuperable.
2. **Miedo del Proveedor:** Si el comprador tiene un botón de `pause` unilateral e ilimitado, puede congelarle el capital de trabajo indefinidamente (*griefing* / abuso de posición).

### 01 · Quién Paga (*Who Pays*)
* **Clientes reales:** PyMEs industriales, operadores de logística y cadena de frío, agroindustria, empresas de servicios/software B2B y DAOs con proveedores físicos.
* **Por qué nos eligen:** Reemplaza cartas de crédito y fideicomisos bancarios caros y lentos (1.5%–3% + costos legales fijos) por una balanza programable donde ni el proveedor cobra sin prueba de entrega, ni el comprador puede secuestrar fondos.

### 02 · Cómo Gana Plata (*How It Earns*)
* **Ingreso Principal — Suscripción SaaS Mensual B2B:**
  * **Starter (\$49/mes):** Hasta 5 proveedores/tramos activos, dashboard web, sellado SHA-256 de remitos/evidencia y gestión manual de disputas.
  * **Pro / Operaciones (\$199/mes):** Hasta 30 flujos activos, integración con `Smart Wallet` corporativa multifirma, API REST en **Go** y webhooks de alertas operativas.
  * **Enterprise (\$499+/mes):** Ventanas de SLA personalizadas, auditoría extendida y conectores directos con ERP / IIoT.
* **Ingreso Secundario — Micro-fee de liquidación (0.2% / 20 bps):**
  * Parametrizado vía `Settings` de `ContractsLibrary` para escalar ingresos en cuentas de alto volumen.

### 03 · Por Qué Ahora (*Measured Gap* — AlphaGrowth Audit)
Cardano obtuvo `51.3 / 100` en la auditoría DeFi de AlphaGrowth, con brechas claras en:
* **Wallets / Business Smart Accounts (`50.0 / 100`)**
* **Multisig & Treasury (`43.8 / 100`)**

Aequitas cubre exactamente el vacío de **cuentas operativas B2B con reglas de protección simétrica**.

### Sinergia con TreeTech y Pleroma (ALCOA+)
* **Hoy (100% construido en el Hackathon):** La prueba criptográfica (`proof_hash`) y la pausa (`Pause`) se operan desde el Frontend + API SaaS en **Go**.
* **Futuro en TreeTech (`treetech.ar`):** **Pleroma** funciona como el ledger local de alta velocidad bajo principios **ALCOA+** (telemetría IIoT sin pagar fees por lectura), y **Aequitas** en Cardano funciona como la capa de liquidación financiera y equilibrio entre partes cuando cierra un lote o salta una alerta crítica.

---

## 3. Arquitectura Técnica (On-Chain + Off-Chain + Go SaaS + Frontend)

### A. Uso de `cardano-init` y `ContractsLibrary` (Criterio *Tools*)
* Primer commit limpio generado por `cardano-init -n aequitas --contracts-library -d yaci` (`8e855c1`).
* **`Settings` (`contracts-library-aiken` + `@contracts-library/meshjs`):** Leído como *reference input* por el validador `aequitas` para respetar el freno global de emergencia del protocolo (`!settings.pause_protocol`).
* Detalle clave de ABI: `settings_typed` en `@contracts-library/meshjs` codifica `current` como un record de un solo campo `Constr(0, [_])` (`ProtocolSettings { pause_protocol: Bool }`), por lo que conservamos compatibilidad directa con los comandos off-chain existentes.

### B. Máquina de Estados del Validador (`aequitas.ak`)

#### `AequitasDatum`
* `buyer: VerificationKeyHash` — Empresa compradora.
* `supplier: VerificationKeyHash` — Proveedor beneficiario.
* `arbitrator: VerificationKeyHash` — Árbitro neutral preacordado en el contrato (o multisig 2-de-3).
* `amount_lovelace: Int` — Monto protegido del tramo.
* `delivery_deadline: Int` — Fecha límite (POSIX ms) para presentar evidencia de entrega.
* `review_window_ms: Int` — Ventana de revisión del comprador luego de `SubmitProof` (ej. 48h; configurable a minutos para demo en vivo en `preprod`).
* `max_pause_duration_ms: Int` — Duración máxima del freno único (ej. 7 días; configurable para demo).
* `proof_hash: Option<ByteArray>` — `None` al crear; `Some(sha256)` al entregar.
* `claimable_after: Int` — Timestamp desde el cual el proveedor puede cobrar si no hubo pausa.
* `pause_used: Bool` — `False` inicial; pasa a `True` de forma irreversible al pausar.
* `pause_until: Option<Int>` — `Some(timestamp)` cuando el freno está activo.

#### Las 5 Acciones (`AequitasRedeemer`)
1. **`SubmitProof { proof_hash }` (Firma: `supplier`)**
   * Antes de `delivery_deadline` y con `proof_hash == None`.
   * Continúa el UTxO en el mismo script con igual valor, fijando `proof_hash = Some(hash)` y `claimable_after = tx.upper_bound + review_window_ms`.
2. **`ReclaimExpired` (Firma: `buyer`)**
   * Si `tx.lower_bound > delivery_deadline` y `proof_hash == None`.
   * El comprador recupera el 100% (protección contra proveedor fantasma).
3. **`Pause` (Firma: `buyer`)**
   * Si `proof_hash != None` y `pause_used == False`.
   * Continúa el UTxO en el mismo script con `pause_used = True` y `pause_until = Some(tx.upper_bound + max_pause_duration_ms)`.
4. **`ResolveDispute { release_to_supplier: Bool }` (Firma: `arbitrator`)**
   * Exclusivamente durante la pausa activa (`tx.upper_bound < pause_until`).
   * Libera al `supplier` o reembolsa al `buyer`.
5. **`Claim` (Firma: `supplier` + reference input `Settings` activo)**
   * Requiere `!settings.pause_protocol` y `proof_hash != None`, y que:
     * No haya pausa (`pause_until == None`) y `tx.lower_bound >= claimable_after`, **O BIEN**
     * La pausa ya haya vencido (`pause_until == Some(t)` y `tx.lower_bound >= t`).

### C. Suite de 9 Tests en Aiken
1. `success_submit_proof_and_claim_happy_path`
2. `success_buyer_reclaim_when_supplier_misses_deadline`
3. `fail_claim_without_delivery_proof`
4. `success_pause_blocks_claim_during_dispute_window`
5. `fail_double_pause_rejected` *(anti-griefing: imposible encadenar pausas)*
6. `success_claim_after_pause_expires` *(vencimiento automático de la pausa)*
7. `success_arbitrator_resolves_during_pause`
8. `fail_arbitrator_after_pause_expired`
9. `fail_claim_when_protocol_settings_paused` *(composición con `ContractsLibrary`)*

### D. Stack SaaS: Go Backend + MeshJS + Frontend (`just frontend`)
* **`off-chain/` (MeshJS / TypeScript):** SDK tipado que consume `blueprint/plutus.json` y construye las 5 transacciones + `Settings`.
* **`backend/` (Go):** Servicio SaaS B2B en Go:
  * Registro de órdenes comerciales, clientes/proveedores y documentos asociados.
  * Cálculo y verificación de hashes **SHA-256** de remitos/lotes (listo para integrarse por webhook con sistemas ALCOA+ como Pleroma).
  * Historial auditable y estado sincronizado para la UI.
* **`frontend/` (Web App + CIP-30 Wallet):**
  * Ejecutable en un comando (`just frontend`) apuntando a **`preprod`**.
  * Vistas de **Comprador**, **Proveedor** y **Árbitro** con reloj de vencimiento del freno en tiempo real.

---

## 4. Plan de Ejecución (Jueves a Domingo)

- [x] **Jueves 10 (Hoy, antes de 20:59 AR / 23:59 UTC):** Proyecto `aequitas` creado con primer commit puro de `cardano-init` (`8e855c1`) → subido a repo público de GitHub (`nicocastronc/aequitas-protocol`) → Kickoff Form enviado.
- [x] **Fase 1 y 2 Completadas (Hoy mismo):** Validador Plutus V3 `on-chain/validators/aequitas.ak` + 20 tests unitarios y de seguridad en Aiken + `AequitasContract` en MeshJS con soporte multi-proveedor (Koios / Blockfrost / Demeter / Yaci) + 12 tests unitarios off-chain.
- [x] **Fase 3 Completada (Hoy mismo):** `Settings` (`5e34d80c45e2744833f32136c5588cf5f77b04e292eb61f1544d5a04`) y `aequitas` (`addr_test1wpt8eclfmzdzrrf896tsp49akd2h0hdjs73lempd8l2gh2gw9clpl`) desplegados y verificados con ciclo real completo en **Cardano Preprod** y documentados en `README.md`.
- [x] **Fase 4 Completada (Hoy mismo):** Servicio SaaS en **Go** (`backend/` con sellado/verificación SHA-256 ALCOA+, órdenes B2B y webhook de incidentes Pleroma + tests Go) + **Frontend Web** (`frontend/` React + Vite + MeshJS CIP-30 conectado a Lace y `preprod` + `.env.example` + `just frontend`).
- [ ] **Viernes / Sábado (Foco Pitch & Inglés):** Probar flujo visual desde el navegador con Lace, preparar el **Pitch PDF** (modelo de ingresos SaaS B2B + guion en inglés simple y contundente) y verificar test E2E de `devnet` antes del commit final del Domingo 13 (15:00 AR / 18:00 UTC).

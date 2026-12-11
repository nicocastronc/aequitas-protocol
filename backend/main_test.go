package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/nicocastronc/aequitas-protocol/backend/internal/alcoa"
)

func TestCanonicalEvidenceSealDeterministicAndTamperProof(t *testing.T) {
	fixedTime := time.Date(2026, 12, 10, 15, 0, 0, 0, time.UTC)
	req := alcoa.SealRequest{
		OrderRef:        "PO-900",
		OperatorID:      "PLEROMA-NODE-7",
		EquipmentSource: "OPC-UA Cold Storage",
		PayloadSummary:  "Batch delivered within 2C-8C SLA",
		MetricsJSON:     `{"tempMax":6.2,"alerts":0}`,
		RecordedAtISO:   "2026-12-10T15:00:00Z",
	}

	att1, err := alcoa.Seal(req, fixedTime)
	if err != nil {
		t.Fatalf("unexpected seal error: %v", err)
	}
	att2, err := alcoa.Seal(req, fixedTime)
	if err != nil {
		t.Fatalf("unexpected second seal error: %v", err)
	}

	if len(att1.ProofHash) != 64 {
		t.Fatalf("expected 64-char SHA-256 hex digest, got %d chars", len(att1.ProofHash))
	}
	if att1.ProofHash != att2.ProofHash {
		t.Fatalf("expected deterministic digest, got %s vs %s", att1.ProofHash, att2.ProofHash)
	}
	if !alcoa.VerifyCanonical(att1.CanonicalJSON, att1.ProofHash) {
		t.Fatalf("expected canonical JSON to verify against proofHash")
	}

	// Tampering even a single character in canonical JSON must invalidate the hash
	tampered := att1.CanonicalJSON + " "
	if alcoa.VerifyCanonical(tampered, att1.ProofHash) {
		t.Fatalf("expected tampered payload to fail SHA-256 verification")
	}
}

func TestSaaSHTTPWorkflowAndPleromaWebhook(t *testing.T) {
	store := NewStore("")
	srv := NewServer(store)

	// 1. Health check
	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/health", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on /api/health, got %d", rec.Code)
	}

	// 2. Create commercial order
	orderBody := `{"orderRef":"PO-777","buyerCompany":"TreeTech Labs","supplierCompany":"SensorGrid SRL","serviceSla":"Zero excursion batch","amountLovelace":"25000000"}`
	rec = httptest.NewRecorder()
	srv.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/orders", bytes.NewBufferString(orderBody)))
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating order, got %d: %s", rec.Code, rec.Body.String())
	}

	// 3. Seal canonical SHA-256 delivery proof
	sealBody := `{"orderRef":"PO-777","operatorId":"OP-42","payloadSummary":"Signed delivery remito #777"}`
	rec = httptest.NewRecorder()
	srv.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/attestations/seal", bytes.NewBufferString(sealBody)))
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 sealing attestation, got %d: %s", rec.Code, rec.Body.String())
	}
	var sealed alcoa.Attestation
	if err := json.Unmarshal(rec.Body.Bytes(), &sealed); err != nil {
		t.Fatalf("unmarshal sealed response: %v", err)
	}

	// 4. Retrieve & verify attestation by 32-byte SHA-256 hash
	rec = httptest.NewRecorder()
	srv.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/attestations/"+sealed.ProofHash, nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 fetching attestation, got %d", rec.Code)
	}

	// 5. Trigger Pleroma IIoT operational alert webhook
	alertBody := `{"orderRef":"PO-777","source":"Pleroma-Edge-01","severity":"CRITICAL","message":"Cold-chain excursion +12.1C detected on pallet sensor"}`
	rec = httptest.NewRecorder()
	srv.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/webhooks/pleroma", bytes.NewBufferString(alertBody)))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on Pleroma webhook, got %d", rec.Code)
	}
}

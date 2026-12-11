package alcoa

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

// SealRequest represents a commercial or operational delivery record to be
// canonicalized into a deterministic 32-byte SHA-256 commitment before
// anchoring on Cardano via Aequitas `SubmitProof`.
type SealRequest struct {
	OrderRef        string `json:"orderRef"`
	OperatorID      string `json:"operatorId"`      // Signatory, author, or external node ID
	EquipmentSource string `json:"equipmentSource"` // Document, ERP, or external IIoT source
	PayloadSummary  string `json:"payloadSummary"`  // Delivery receipt / milestone summary
	MetricsJSON     string `json:"metricsJson"`     // Structured metadata snapshot
	RecordedAtISO   string `json:"recordedAtIso"`   // Capture timestamp (RFC3339)
}

// CanonicalPayload has a deterministic field order so any auditor, buyer, or
// arbitrator can recompute `SHA-256(CanonicalJSON)` off-chain and match it
// byte-for-byte against `AequitasDatum.proof_hash` on Cardano.
type CanonicalPayload struct {
	Schema          string `json:"schema"`
	OrderRef        string `json:"orderRef"`
	OperatorID      string `json:"operatorId"`
	EquipmentSource string `json:"equipmentSource"`
	PayloadSummary  string `json:"payloadSummary"`
	MetricsJSON     string `json:"metricsJson"`
	RecordedAtISO   string `json:"recordedAtIso"`
}

// Attestation is the stored off-chain evidence record paired with an on-chain proof_hash.
type Attestation struct {
	ProofHash      string           `json:"proofHash"`
	CanonicalJSON  string           `json:"canonicalJson"`
	Payload        CanonicalPayload `json:"payload"`
	FieldsVerified map[string]bool  `json:"fieldsVerified"`
	SealedAtISO    string           `json:"sealedAtIso"`
}

// Seal validates required fields and computes the deterministic 32-byte SHA-256 digest.
func Seal(req SealRequest, now time.Time) (Attestation, error) {
	orderRef := strings.TrimSpace(req.OrderRef)
	operatorID := strings.TrimSpace(req.OperatorID)
	summary := strings.TrimSpace(req.PayloadSummary)
	source := strings.TrimSpace(req.EquipmentSource)
	if source == "" {
		source = "Aequitas-B2B-Portal"
	}
	metrics := strings.TrimSpace(req.MetricsJSON)
	if metrics == "" {
		metrics = "{}"
	}
	recordedAt := strings.TrimSpace(req.RecordedAtISO)
	if recordedAt == "" {
		recordedAt = now.UTC().Format(time.RFC3339)
	}

	if orderRef == "" {
		return Attestation{}, errors.New("orderRef is required")
	}
	if operatorID == "" {
		return Attestation{}, errors.New("operatorId is required")
	}
	if summary == "" {
		return Attestation{}, errors.New("payloadSummary is required")
	}

	canonical := CanonicalPayload{
		Schema:          "aequitas.evidence.v1",
		OrderRef:        orderRef,
		OperatorID:      operatorID,
		EquipmentSource: source,
		PayloadSummary:  summary,
		MetricsJSON:     metrics,
		RecordedAtISO:   recordedAt,
	}

	rawBytes, err := json.Marshal(canonical)
	if err != nil {
		return Attestation{}, err
	}
	sum := sha256.Sum256(rawBytes)
	hashHex := hex.EncodeToString(sum[:])

	return Attestation{
		ProofHash:     hashHex,
		CanonicalJSON: string(rawBytes),
		Payload:       canonical,
		FieldsVerified: map[string]bool{
			"orderRefPresent":  orderRef != "",
			"signatoryPresent": operatorID != "",
			"summaryPresent":   summary != "",
			"timestampPresent": recordedAt != "",
			"sha256Computed":   true,
		},
		SealedAtISO: now.UTC().Format(time.RFC3339),
	}, nil
}

// VerifyCanonical recomputes SHA-256 over `canonicalJSON` and checks equality with `expectedHashHex`.
func VerifyCanonical(canonicalJSON string, expectedHashHex string) bool {
	cleaned := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(expectedHashHex), "0x"))
	if len(cleaned) != 64 {
		return false
	}
	sum := sha256.Sum256([]byte(canonicalJSON))
	return hex.EncodeToString(sum[:]) == cleaned
}

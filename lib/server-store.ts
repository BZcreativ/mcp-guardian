import type {
  InspectionResult,
  Intent,
  ProposedTransaction,
} from "../types/guardian";

// Server-side in-memory store for TOCTOU & replay protection.
// Stores non-sensitive inspection bindings (never keys, OAuth tokens, or seeds).
type StoredInspection = {
  inspection: InspectionResult;
  intent: Intent;
  proposal: ProposedTransaction;
  consumed: boolean;
};

const globalStore = globalThis as unknown as {
  __guardianInspections?: Map<string, StoredInspection>;
};

export function getInspectionStore(): Map<string, StoredInspection> {
  if (!globalStore.__guardianInspections) {
    globalStore.__guardianInspections = new Map();
  }
  return globalStore.__guardianInspections;
}

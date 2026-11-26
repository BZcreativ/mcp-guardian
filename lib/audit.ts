import type { AuditReceipt } from "../types/guardian";

const STORAGE_KEY = "mcp_guardian_receipts_v1";
const RECEIPTS_EVENT = "mcp-guardian-receipts-updated";
const EMPTY_RECEIPTS: AuditReceipt[] = [];

let cachedRaw: string | null = null;
let cachedParsed: AuditReceipt[] = EMPTY_RECEIPTS;

export function loadReceipts(): AuditReceipt[] {
  if (typeof window === "undefined") return EMPTY_RECEIPTS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      cachedRaw = null;
      cachedParsed = EMPTY_RECEIPTS;
      return EMPTY_RECEIPTS;
    }
    if (raw === cachedRaw) return cachedParsed;
    const parsed = JSON.parse(raw);
    cachedRaw = raw;
    cachedParsed = Array.isArray(parsed) ? parsed : EMPTY_RECEIPTS;
    return cachedParsed;
  } catch {
    return EMPTY_RECEIPTS;
  }
}

export function getServerReceiptsSnapshot(): AuditReceipt[] {
  return EMPTY_RECEIPTS;
}

export function subscribeReceipts(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => callback();
  window.addEventListener("storage", handler);
  window.addEventListener(RECEIPTS_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(RECEIPTS_EVENT, handler);
  };
}

export function saveReceipt(receipt: AuditReceipt): AuditReceipt[] {
  if (typeof window === "undefined") return EMPTY_RECEIPTS;
  const existing = loadReceipts();
  const next = [receipt, ...existing.filter((r) => r.id !== receipt.id)].slice(
    0,
    50
  );
  try {
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedParsed = next;
    window.dispatchEvent(new Event(RECEIPTS_EVENT));
  } catch {
    // ignore quota errors in MVP
  }
  return next;
}

export function clearReceipts(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
  cachedRaw = null;
  cachedParsed = EMPTY_RECEIPTS;
  window.dispatchEvent(new Event(RECEIPTS_EVENT));
}

export function formatReceiptText(receipt: AuditReceipt): string {
  const lines = [
    `GUARDIAN RECEIPT: ${receipt.id}`,
    `Timestamp: ${receipt.createdAt}`,
    `Mode: ${receipt.mode}`,
    `Intent: ${receipt.rawInstruction}`,
    `Intent Hash: ${receipt.intent.intentHash}`,
    `Proposal Tool: ${receipt.proposal.rawMcpTool}`,
    `Proposal Hash: ${receipt.proposal.proposalHash}`,
    `Verdict: ${receipt.inspection.verdict}`,
    `Reason Codes: ${receipt.inspection.reasonCodes.length > 0 ? receipt.inspection.reasonCodes.join(", ") : "NONE"}`,
  ];

  if (receipt.inspection.reasons.length > 0) {
    lines.push("Findings:");
    for (const r of receipt.inspection.reasons) {
      lines.push(`- ${r}`);
    }
  } else {
    lines.push("Findings: All checked parameters match the locked intent.");
  }

  lines.push(
    `Tangem request submitted: ${receipt.tangemSubmitted ? `Yes (${receipt.tangemIntentId ?? "demo"})` : "No"}`
  );
  return lines.join("\n");
}

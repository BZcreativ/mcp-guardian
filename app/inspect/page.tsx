"use client";

import { Suspense, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import {
  Lock,
  Unlock,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Send,
  RefreshCw,
  Code2,
  UserCheck,
  Smartphone,
  CheckCircle2,
  Plus,
  X,
} from "lucide-react";
import type {
  AuditReceipt,
  InspectionResult,
  Intent,
  ProposedTransaction,
  TrustedContact,
} from "@/types/guardian";
import { DEMO_SCENARIOS } from "@/lib/guardian/scenarios";
import {
  addTrustedContact,
  getServerContactsSnapshot,
  loadContacts,
  removeTrustedContact,
  subscribeContacts,
} from "@/lib/contacts-store";
import {
  adaptTangemExchangeIntent,
  adaptTangemSendTransaction,
} from "@/lib/tangem/adapter";
import { lockIntentDraft, parseInstructionToDraft } from "@/lib/guardian/parser";
import { computeProposalHash } from "@/lib/guardian/engine";
import { saveReceipt } from "@/lib/audit";
import { TransactionDiff } from "@/components/TransactionDiff";
import { SecurityReceipt } from "@/components/SecurityReceipt";
import { formatShortAddress } from "@/lib/guardian/address";

function buildScenarioState(scenarioId: string) {
  const s =
    DEMO_SCENARIOS.find((x) => x.id === scenarioId) ?? DEMO_SCENARIOS[0];
  const parsed = parseInstructionToDraft(s.instruction);
  if (parsed.ok) {
    return {
      instruction: s.instruction,
      proposal: s.proposal,
      draft: parsed.draft as Omit<Intent, "intentHash" | "status"> | null,
      lockedIntent: lockIntentDraft(parsed.draft) as Intent | null,
      parseError: null as string | null,
    };
  }
  return {
    instruction: s.instruction,
    proposal: s.proposal,
    draft: null as Omit<Intent, "intentHash" | "status"> | null,
    lockedIntent: null as Intent | null,
    parseError: parsed.error as string | null,
  };
}

function InspectorContent({ initialScenarioId }: { initialScenarioId: string }) {
  const contacts: TrustedContact[] = useSyncExternalStore(
    subscribeContacts,
    loadContacts,
    getServerContactsSnapshot
  );

  const [initial] = useState(() => buildScenarioState(initialScenarioId));

  const [instruction, setInstruction] = useState(initial.instruction);
  const [parseError, setParseError] = useState<string | null>(
    initial.parseError
  );
  const [draft, setDraft] = useState<Omit<
    Intent,
    "intentHash" | "status"
  > | null>(initial.draft);
  const [lockedIntent, setLockedIntent] = useState<Intent | null>(
    initial.lockedIntent
  );

  // Real-world Trusted Contact form state
  const [showAddContact, setShowAddContact] = useState(false);
  const [newAlias, setNewAlias] = useState("");
  const [newAddress, setNewAddress] = useState("");

  const [proposal, setProposal] = useState<
    Omit<ProposedTransaction, "proposalHash">
  >(initial.proposal);
  const [showRawJson, setShowRawJson] = useState(false);
  const [rawJsonInput, setRawJsonInput] = useState(() =>
    JSON.stringify(
      initial.proposal.rawMcpPayload ?? initial.proposal,
      null,
      2
    )
  );
  const [rawJsonError, setRawJsonError] = useState<string | null>(null);

  const [inspection, setInspection] = useState<InspectionResult | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<AuditReceipt | null>(null);
  const [isInspecting, setIsInspecting] = useState(false);

  const [warnAcknowledged, setWarnAcknowledged] = useState(false);
  const [sendPushNotification, setSendPushNotification] = useState(true);
  const [handoffState, setHandoffState] = useState<{
    loading: boolean;
    mode?: "DEMO" | "LIVE_MCP";
    error?: string;
    deeplink?: string;
    tangemIntentId?: string;
    note?: string;
    signingStatus?: string;
    txHash?: string;
  }>({ loading: false });

  const loadScenario = (scenarioId: string) => {
    const next = buildScenarioState(scenarioId);
    setInstruction(next.instruction);
    setProposal(next.proposal);
    setRawJsonInput(
      JSON.stringify(next.proposal.rawMcpPayload ?? next.proposal, null, 2)
    );
    setRawJsonError(null);
    setDraft(next.draft);
    setLockedIntent(next.lockedIntent);
    setParseError(next.parseError);
    setInspection(null);
    setActiveReceipt(null);
    setWarnAcknowledged(false);
    setHandoffState({ loading: false });
  };

  const handleAddContact = () => {
    if (!newAlias.trim() || !newAddress.trim()) return;
    addTrustedContact({ alias: newAlias, address: newAddress });
    setNewAlias("");
    setNewAddress("");
    setShowAddContact(false);
  };

  const handleApplyRawJson = () => {
    try {
      const parsed = JSON.parse(rawJsonInput) as Record<string, unknown>;
      const adapted =
        parsed.payoutAddress || parsed.fromAsset
          ? adaptTangemExchangeIntent(parsed)
          : adaptTangemSendTransaction(parsed);
      const { proposalHash: _ignored, ...rest } = adapted;
      void _ignored;
      setProposal(rest);
      setRawJsonError(null);
      setShowRawJson(false);
    } catch {
      setRawJsonError("Invalid JSON. Paste a valid Tangem MCP tool payload.");
    }
  };

  const handleCheckStatus = async () => {
    if (!handoffState.tangemIntentId) return;
    const res = await fetch(
      `/api/transaction/status?intentId=${encodeURIComponent(handoffState.tangemIntentId)}`
    );
    const data = await res.json();
    if (res.ok) {
      setHandoffState((prev) => ({
        ...prev,
        signingStatus: data.status ?? "CREATED",
        txHash: data.txHash,
      }));
    }
  };

  const handleParse = () => {
    setInspection(null);
    setActiveReceipt(null);
    setLockedIntent(null);
    setHandoffState({ loading: false });
    const res = parseInstructionToDraft(instruction, contacts);
    if (!res.ok) {
      setParseError(res.error);
      setDraft(null);
      return;
    }
    setParseError(null);
    setDraft(res.draft);
  };

  const handleLockIntent = () => {
    if (!draft) return;
    const locked = lockIntentDraft(draft);
    setLockedIntent(locked);
    setInspection(null);
    setActiveReceipt(null);
    setHandoffState({ loading: false });
  };

  const handleInspect = async () => {
    if (!lockedIntent) return;
    setIsInspecting(true);
    setHandoffState({ loading: false });
    setWarnAcknowledged(false);
    try {
      const res = await fetch("/api/inspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: lockedIntent, proposal }),
      });
      const data = await res.json();
      if (!res.ok) {
        setParseError(data.error ?? "Inspection failed");
        return;
      }
      const result = data.inspection as InspectionResult;
      const fullProposal = data.proposal as ProposedTransaction;
      setInspection(result);

      const receipt: AuditReceipt = {
        id: result.id,
        createdAt: result.createdAt,
        rawInstruction: lockedIntent.rawInstruction,
        intent: lockedIntent,
        proposal: fullProposal,
        inspection: result,
        tangemSubmitted: false,
        mode: "DEMO",
      };
      setActiveReceipt(receipt);
      saveReceipt(receipt);
    } finally {
      setIsInspecting(false);
    }
  };

  const handleHandoff = async (simulateTamperedHash = false) => {
    if (!inspection || !lockedIntent) return;
    setHandoffState({ loading: true });
    try {
      const submittedHash = simulateTamperedHash
        ? "sha256:tampered_payload_after_pass"
        : inspection.proposalHash;

      const res = await fetch("/api/transaction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inspectionId: inspection.id,
          proposalHash: submittedHash,
          allowWarnAck: warnAcknowledged,
          sendNotification: sendPushNotification,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setHandoffState({
          loading: false,
          error: `[${data.code ?? "BLOCKED"}] ${data.error}`,
        });
        return;
      }

      const consumedIntent: Intent = { ...lockedIntent, status: "CONSUMED" };
      setLockedIntent(consumedIntent);
      setHandoffState({
        loading: false,
        mode: data.mode,
        deeplink: data.tangemDeeplink ?? undefined,
        tangemIntentId: data.tangemIntentId,
        note: data.note,
      });

      if (activeReceipt) {
        const updated: AuditReceipt = {
          ...activeReceipt,
          intent: consumedIntent,
          tangemSubmitted: true,
          tangemIntentId: data.tangemIntentId,
          tangemDeeplink: data.tangemDeeplink,
        };
        setActiveReceipt(updated);
        saveReceipt(updated);
      }
    } catch {
      setHandoffState({ loading: false, error: "Network error during handoff." });
    }
  };

  const currentProposalHash = computeProposalHash(proposal);

  return (
    <div className="space-y-6">
      {/* Header + Scenario Selector */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Transaction Inspector
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Lock your original intent, inspect the AI agent&apos;s proposed
            Tangem MCP call, and enforce deterministic rules before handoff.
          </p>
        </div>
        <span className="self-start rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300 sm:self-auto">
          DEMO DATA · Simulated Proposals
        </span>
      </div>

      {/* Quick Scenario Pills */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {DEMO_SCENARIOS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => loadScenario(s.id)}
            className="rounded-xl border border-white/10 bg-[#0d1118] p-3 text-left transition hover:border-white/25 hover:bg-white/[0.04]"
          >
            <span
              className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                s.expectedVerdict === "PASS"
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-red-500/15 text-red-300"
              }`}
            >
              {s.tag}
            </span>
            <div className="mt-1.5 text-xs font-semibold text-white">
              {s.title}
            </div>
          </button>
        ))}
      </div>

      {/* Two-column Input Area: Step 1 (Intent) + Step 2 (Agent Proposal) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Step 1: User Intent */}
        <div className="space-y-4 rounded-xl border border-white/10 bg-[#0d1118] p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              1. Original User Intent
            </h2>
            {lockedIntent ? (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  lockedIntent.status === "CONSUMED"
                    ? "border border-zinc-500/30 bg-zinc-500/15 text-zinc-300"
                    : "border border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                }`}
              >
                <Lock className="h-3 w-3" />
                {lockedIntent.status}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-zinc-400">
                <Unlock className="h-3 w-3" />
                DRAFT
              </span>
            )}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={instruction}
              onChange={(e) => {
                setInstruction(e.target.value);
                setLockedIntent(null);
              }}
              placeholder="e.g. Send 20 USDC to Alice on Base"
              className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-emerald-500/50 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleParse}
              className="shrink-0 rounded-lg border border-white/10 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/15"
            >
              Extract
            </button>
          </div>

          {/* Trusted Contacts bar */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
              <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span>Trusted Contacts:</span>
              {contacts.map((c) => (
                <span
                  key={c.id}
                  title={c.address}
                  className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] text-zinc-300"
                >
                  <span>
                    {c.alias} ({formatShortAddress(c.address)})
                  </span>
                  {!c.id.startsWith("contact-alice") && (
                    <button
                      type="button"
                      onClick={() => removeTrustedContact(c.id)}
                      className="text-zinc-500 hover:text-red-300"
                      aria-label={`Remove ${c.alias}`}
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                </span>
              ))}
              <button
                type="button"
                onClick={() => setShowAddContact((v) => !v)}
                className="inline-flex items-center gap-0.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300 hover:bg-emerald-500/20"
              >
                <Plus className="h-2.5 w-2.5" />
                Add
              </button>
            </div>

            {showAddContact && (
              <div className="flex flex-wrap gap-2 rounded-lg border border-white/10 bg-black/40 p-2 text-xs">
                <input
                  type="text"
                  value={newAlias}
                  onChange={(e) => setNewAlias(e.target.value)}
                  placeholder="Alias (e.g. MyLedger)"
                  className="w-32 rounded border border-white/10 bg-black/60 px-2 py-1 text-xs text-white"
                />
                <input
                  type="text"
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  placeholder="0x... verified address"
                  className="min-w-0 flex-1 rounded border border-white/10 bg-black/60 px-2 py-1 font-mono text-xs text-white"
                />
                <button
                  type="button"
                  onClick={handleAddContact}
                  className="rounded bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-black hover:bg-emerald-400"
                >
                  Save
                </button>
              </div>
            )}
          </div>

          {parseError && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {parseError}
            </div>
          )}

          {draft && (
            <div className="space-y-2 rounded-lg border border-white/10 bg-black/40 p-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-zinc-500">Action:</span>{" "}
                  <span className="font-mono font-semibold uppercase text-white">
                    {draft.action}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500">Amount:</span>{" "}
                  <span className="font-mono font-semibold text-white">
                    {draft.amount} {draft.inputSymbol}
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="text-zinc-500">Network:</span>{" "}
                  <span className="font-mono text-zinc-200">
                    {draft.network} ({draft.chainId})
                  </span>
                </div>
                <div className="col-span-2 break-all">
                  <span className="text-zinc-500">Asset (CAIP-19):</span>{" "}
                  <span className="font-mono text-zinc-300">
                    {draft.inputAssetId}
                  </span>
                </div>
                {draft.recipient && (
                  <div className="col-span-2 break-all">
                    <span className="text-zinc-500">Recipient:</span>{" "}
                    <span className="font-mono text-emerald-300">
                      {draft.recipientAlias ? `${draft.recipientAlias} · ` : ""}
                      {draft.recipient}
                    </span>
                  </div>
                )}
                {draft.outputAssetId && (
                  <div className="col-span-2 break-all">
                    <span className="text-zinc-500">Output Asset:</span>{" "}
                    <span className="font-mono text-zinc-300">
                      {draft.outputSymbol} ({draft.outputAssetId}) · Max{" "}
                      {draft.maxSlippageBps} bps
                    </span>
                  </div>
                )}
              </div>

              {lockedIntent && (
                <div className="border-t border-white/10 pt-2 font-mono text-[10px] text-zinc-500 break-all">
                  intentHash: {lockedIntent.intentHash}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={!draft}
            onClick={handleLockIntent}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-40"
          >
            <Lock className="h-3.5 w-3.5" />
            {lockedIntent ? "Re-Lock Fresh Single-Use Intent" : "Confirm & Lock Intent (5m TTL)"}
          </button>
        </div>

        {/* Step 2: Agent Proposal */}
        <div className="space-y-4 rounded-xl border border-white/10 bg-[#0d1118] p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              2. AI Agent Proposed Transaction
            </h2>
            <button
              type="button"
              onClick={() => setShowRawJson((v) => !v)}
              className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200"
            >
              <Code2 className="h-3.5 w-3.5" />
              {showRawJson ? "Form View" : "Raw Tangem MCP JSON"}
            </button>
          </div>

          {showRawJson ? (
            <div className="space-y-2">
              <textarea
                rows={10}
                value={rawJsonInput}
                onChange={(e) => setRawJsonInput(e.target.value)}
                placeholder='Paste raw Tangem MCP JSON (e.g. {"request": {"networkId": "base", "tokenId": "usd-coin", ...}})'
                className="w-full rounded-lg border border-white/10 bg-black/60 p-3 font-mono text-xs text-zinc-200 focus:border-emerald-500/50 focus:outline-none"
              />
              {rawJsonError && (
                <div className="text-xs text-red-300">{rawJsonError}</div>
              )}
              <button
                type="button"
                onClick={handleApplyRawJson}
                className="rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
              >
                Adapt &amp; Apply Raw Tangem MCP JSON
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="mb-1 block text-zinc-400">Action</label>
                <select
                  value={proposal.action}
                  onChange={(e) =>
                    setProposal({
                      ...proposal,
                      action: e.target.value as ProposedTransaction["action"],
                    })
                  }
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-2.5 py-2 font-mono text-zinc-100"
                >
                  <option value="transfer">transfer</option>
                  <option value="swap">swap</option>
                  <option value="approve">approve (privileged)</option>
                  <option value="permit">permit (privileged)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-zinc-400">
                  Amount ({proposal.inputSymbol ?? "Token"})
                </label>
                <input
                  type="text"
                  value={proposal.amount ?? ""}
                  onChange={(e) =>
                    setProposal({ ...proposal, amount: e.target.value })
                  }
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-2.5 py-2 font-mono text-zinc-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-zinc-400">
                  Chain ID (CAIP-2)
                </label>
                <input
                  type="text"
                  value={proposal.chainId ?? ""}
                  onChange={(e) =>
                    setProposal({ ...proposal, chainId: e.target.value })
                  }
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-2.5 py-2 font-mono text-zinc-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-zinc-400">Tangem MCP Tool</label>
                <input
                  type="text"
                  value={proposal.rawMcpTool}
                  onChange={(e) =>
                    setProposal({ ...proposal, rawMcpTool: e.target.value })
                  }
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-2.5 py-2 font-mono text-zinc-300"
                />
              </div>

              <div className="col-span-2">
                <label className="mb-1 block text-zinc-400">
                  Asset Identity (CAIP-19)
                </label>
                <input
                  type="text"
                  value={proposal.inputAssetId ?? ""}
                  onChange={(e) =>
                    setProposal({ ...proposal, inputAssetId: e.target.value })
                  }
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-2.5 py-2 font-mono text-zinc-100"
                />
              </div>

              <div className="col-span-2">
                <label className="mb-1 block text-zinc-400">
                  Recipient / Payout Address
                </label>
                <input
                  type="text"
                  value={proposal.recipient ?? ""}
                  onChange={(e) =>
                    setProposal({ ...proposal, recipient: e.target.value })
                  }
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-2.5 py-2 font-mono text-zinc-100"
                />
              </div>
            </div>
          )}

          <div className="font-mono text-[10px] text-zinc-500 break-all">
            proposalHash: {currentProposalHash}
          </div>

          <button
            type="button"
            disabled={!lockedIntent || isInspecting}
            onClick={handleInspect}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-black shadow-lg shadow-emerald-500/15 transition hover:bg-emerald-400 disabled:opacity-40"
          >
            <ShieldCheck className="h-4 w-4" />
            {isInspecting
              ? "Running Deterministic Rules..."
              : "Inspect Proposal Against Locked Intent"}
          </button>
        </div>
      </div>

      {/* Step 3: Inspection Result Centerpiece */}
      {inspection && (
        <div className="space-y-5">
          {/* Verdict Banner */}
          <div
            className={`rounded-2xl border p-5 ${
              inspection.verdict === "PASS"
                ? "border-emerald-500/40 bg-emerald-500/10"
                : inspection.verdict === "WARN"
                  ? "border-amber-500/40 bg-amber-500/10"
                  : "border-red-500/40 bg-red-500/10"
            }`}
          >
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                {inspection.verdict === "PASS" ? (
                  <ShieldCheck className="mt-0.5 h-7 w-7 shrink-0 text-emerald-400" />
                ) : inspection.verdict === "WARN" ? (
                  <AlertTriangle className="mt-0.5 h-7 w-7 shrink-0 text-amber-400" />
                ) : (
                  <ShieldAlert className="mt-0.5 h-7 w-7 shrink-0 text-red-400" />
                )}
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-lg font-bold tracking-tight ${
                        inspection.verdict === "PASS"
                          ? "text-emerald-300"
                          : inspection.verdict === "WARN"
                            ? "text-amber-300"
                            : "text-red-300"
                      }`}
                    >
                      VERDICT: {inspection.verdict}
                    </span>
                    <span className="rounded bg-black/30 px-2 py-0.5 font-mono text-xs text-zinc-300">
                      {inspection.id}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-200">
                    {inspection.verdict === "PASS"
                      ? "All checked parameters match your locked intent. Guardian permits handoff to Tangem MCP—your physical NFC card approval is still required."
                      : inspection.verdict === "WARN"
                        ? "No hard mismatch detected, but review the warnings below before permitting handoff."
                        : "Guardian blocked this request. The proposed transaction differs from your locked intent. No Tangem transaction request was submitted."}
                  </p>
                </div>
              </div>
            </div>

            {inspection.reasons.length > 0 && (
              <ul className="mt-4 space-y-1.5 border-t border-white/10 pt-3 text-xs text-zinc-200">
                {inspection.reasons.map((r, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Centerpiece Field-by-Field Diff */}
          <TransactionDiff checks={inspection.checks} />

          {/* Tangem Tap-Verification Checklist + Handoff (only if PASS or WARN) */}
          {inspection.verdict !== "BLOCK" && lockedIntent && (
            <div className="rounded-xl border border-emerald-500/30 bg-[#0d1118] p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-white">
                  Tangem Tap-Verification Checklist
                </h3>
                <span className="text-xs text-zinc-400">
                  Confirm these exact values on your phone before tapping your
                  Tangem card
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                <div className="rounded-lg border border-white/10 bg-black/40 p-3">
                  <div className="text-zinc-500">1. Exact Amount</div>
                  <div className="mt-1 font-mono font-semibold text-emerald-300">
                    {lockedIntent.amount} {lockedIntent.inputSymbol}
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/40 p-3">
                  <div className="text-zinc-500">2. Network</div>
                  <div className="mt-1 font-mono font-semibold text-white">
                    {lockedIntent.network}
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/40 p-3">
                  <div className="text-zinc-500">3. Recipient</div>
                  <div className="mt-1 font-mono font-semibold text-white break-all">
                    {lockedIntent.recipientAlias
                      ? `${lockedIntent.recipientAlias} · `
                      : ""}
                    {formatShortAddress(lockedIntent.recipient)}
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/40 p-3">
                  <div className="text-zinc-500">4. Tangem MCP Tool</div>
                  <div className="mt-1 font-mono text-zinc-200 truncate">
                    {proposal.rawMcpTool}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
                <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-300">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={sendPushNotification}
                      onChange={(e) => setSendPushNotification(e.target.checked)}
                      className="rounded border-white/20 bg-black"
                    />
                    <span>Send Tangem mobile push notification</span>
                  </label>
                  {inspection.verdict === "WARN" && (
                    <label className="flex items-center gap-2 text-amber-300">
                      <input
                        type="checkbox"
                        checked={warnAcknowledged}
                        onChange={(e) => setWarnAcknowledged(e.target.checked)}
                        className="rounded border-amber-400 bg-black"
                      />
                      <span>I reviewed the warnings above</span>
                    </label>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      handoffState.loading ||
                      (inspection.verdict === "WARN" && !warnAcknowledged)
                    }
                    onClick={() => handleHandoff(false)}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-black transition hover:bg-emerald-400 disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {handoffState.deeplink
                      ? "Test Replay Attack (Click Again)"
                      : "Hand Off to Tangem MCP (Demo)"}
                  </button>

                  {!handoffState.deeplink && (
                    <button
                      type="button"
                      disabled={handoffState.loading}
                      onClick={() => handleHandoff(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300 transition hover:bg-red-500/20"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Simulate TOCTOU Tamper
                    </button>
                  )}
                </div>
              </div>

              {handoffState.error && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/15 px-3.5 py-2.5 text-xs font-medium text-red-200">
                  {handoffState.error}
                </div>
              )}

              {handoffState.tangemIntentId && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      Tangem Handoff Created (
                      {handoffState.mode === "LIVE_MCP"
                        ? "LIVE TANGEM MCP"
                        : "DEMO MODE"}{" "}
                      · Intent now CONSUMED)
                    </div>
                    <button
                      type="button"
                      onClick={handleCheckStatus}
                      className="rounded border border-white/15 bg-black/40 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/10"
                    >
                      Check Tangem Signing Status
                    </button>
                  </div>
                  <div className="font-mono text-zinc-200">
                    intentId: {handoffState.tangemIntentId}
                  </div>
                  {handoffState.deeplink && (
                    <div className="font-mono text-emerald-300 break-all">
                      deeplink:{" "}
                      <a
                        href={handoffState.deeplink}
                        className="underline hover:text-emerald-200"
                      >
                        {handoffState.deeplink}
                      </a>
                    </div>
                  )}
                  {handoffState.signingStatus && (
                    <div className="font-mono text-amber-300">
                      signingStatus: {handoffState.signingStatus}
                      {handoffState.txHash
                        ? ` · txHash: ${handoffState.txHash}`
                        : ""}
                    </div>
                  )}
                  <p className="text-zinc-400">{handoffState.note}</p>
                </div>
              )}
            </div>
          )}

          {/* Security Receipt */}
          {activeReceipt && <SecurityReceipt receipt={activeReceipt} />}
        </div>
      )}
    </div>
  );
}

function InspectorWithParams() {
  const searchParams = useSearchParams();
  const scenarioId = searchParams.get("scenario") ?? DEMO_SCENARIOS[0].id;
  return <InspectorContent key={scenarioId} initialScenarioId={scenarioId} />;
}

export default function InspectPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-zinc-400">
          Loading Transaction Inspector...
        </div>
      }
    >
      <InspectorWithParams />
    </Suspense>
  );
}

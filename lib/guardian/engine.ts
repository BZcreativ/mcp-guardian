import Decimal from "decimal.js";
import type {
  FieldCheck,
  InspectionResult,
  Intent,
  ProposedTransaction,
  ReasonCode,
  Verdict,
  WalletBalanceItem,
} from "../../types/guardian.ts";
import {
  addressesEqual,
  detectLookalikeAddress,
  isValidAddress,
} from "./address.ts";
import { computeCanonicalHash } from "./hash.ts";

export type EngineOptions = {
  now?: Date;
  userWalletAddress?: string;
  walletBalances?: WalletBalanceItem[];
  highImpactRatioThreshold?: number; // default 0.5 (50% of wallet balance)
  strictBalanceGuard?: boolean;
};

const DANGEROUS_UNMAPPED_KEYS = new Set([
  "data",
  "calldata",
  "delegate",
  "delegatecall",
  "spender",
  "permit",
  "signature",
]);

function parseDecimalStrict(val?: string): Decimal | null {
  if (val === undefined || val === null) return null;
  const trimmed = val.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  try {
    const d = new Decimal(trimmed);
    if (!d.isFinite() || d.isNegative()) return null;
    return d;
  } catch {
    return null;
  }
}

export function computeIntentHash(intent: Omit<Intent, "intentHash" | "status">): string {
  return computeCanonicalHash({
    id: intent.id,
    action: intent.action,
    chainId: intent.chainId,
    inputAssetId: intent.inputAssetId,
    inputDecimals: intent.inputDecimals,
    amount: intent.amount,
    recipient: intent.recipient,
    outputAssetId: intent.outputAssetId,
    minAmountOut: intent.minAmountOut,
    maxSlippageBps: intent.maxSlippageBps,
    memo: intent.memo,
    maxFee: intent.maxFee,
    expiresAt: intent.expiresAt,
  });
}

export function computeProposalHash(
  proposal: Omit<ProposedTransaction, "proposalHash">
): string {
  return computeCanonicalHash({
    action: proposal.action,
    chainId: proposal.chainId,
    network: proposal.network,
    inputAssetId: proposal.inputAssetId,
    inputDecimals: proposal.inputDecimals,
    amount: proposal.amount,
    recipient: proposal.recipient,
    fromAddress: proposal.fromAddress,
    outputAssetId: proposal.outputAssetId,
    minAmountOut: proposal.minAmountOut,
    slippageBps: proposal.slippageBps,
    memo: proposal.memo,
    fee: proposal.fee,
    hasArbitraryCalldata: proposal.hasArbitraryCalldata,
    unmappedParams: proposal.unmappedParams,
    rawMcpTool: proposal.rawMcpTool,
    rawMcpPayload: proposal.rawMcpPayload,
  });
}

/**
 * Deterministic policy/risk engine.
 * Pure, synchronous, zero LLM involvement in the verdict.
 */
export function evaluateTransaction(
  intent: Intent,
  proposal: ProposedTransaction,
  options: EngineOptions = {}
): InspectionResult {
  const now = options.now ?? new Date();
  const checks: FieldCheck[] = [];
  const reasonCodes = new Set<ReasonCode>();
  const reasons: string[] = [];
  let hasBlock = false;
  let hasWarn = false;

  const addBlock = (code: ReasonCode, message: string) => {
    hasBlock = true;
    reasonCodes.add(code);
    reasons.push(message);
  };

  const addWarn = (code: ReasonCode, message: string) => {
    hasWarn = true;
    reasonCodes.add(code);
    reasons.push(message);
  };

  // 1. Intent lifecycle & replay protection
  const isExpired = new Date(intent.expiresAt).getTime() <= now.getTime();
  if (intent.status === "CONSUMED" || intent.status === "EXPIRED" || isExpired) {
    const stateLabel =
      intent.status === "CONSUMED"
        ? "CONSUMED (already handed off)"
        : "EXPIRED";
    checks.push({
      field: "Intent Lifecycle",
      expected: "LOCKED & unexpired",
      actual: stateLabel,
      status: "MISMATCH",
      reasonCode: "INTENT_REPLAY_OR_EXPIRED",
      detail:
        "Locked intents are single-use with a short TTL to prevent agent replay loops.",
    });
    addBlock(
      "INTENT_REPLAY_OR_EXPIRED",
      `Locked intent is ${stateLabel}. Create and confirm a new intent before submitting.`
    );
  } else if (intent.status !== "LOCKED") {
    checks.push({
      field: "Intent Lifecycle",
      expected: "LOCKED",
      actual: intent.status,
      status: "MISMATCH",
      reasonCode: "MISSING_CRITICAL_FIELD",
      detail: "User must review and lock the intent before inspection.",
    });
    addBlock(
      "MISSING_CRITICAL_FIELD",
      "Intent has not been explicitly locked by the user."
    );
  } else {
    checks.push({
      field: "Intent Lifecycle",
      expected: "LOCKED (single-use)",
      actual: "LOCKED (valid)",
      status: "MATCH",
    });
  }

  // 2. Privileged / unexpected actions & arbitrary calldata
  if (
    proposal.action === "approve" ||
    proposal.action === "permit" ||
    proposal.action === "unknown" ||
    proposal.hasArbitraryCalldata
  ) {
    checks.push({
      field: "Action",
      expected: intent.action,
      actual: proposal.hasArbitraryCalldata
        ? `${proposal.action} (+ arbitrary calldata)`
        : proposal.action,
      status: "MISMATCH",
      reasonCode: "UNEXPECTED_PRIVILEGED_ACTION",
      detail:
        "Privileged approvals, permits, and arbitrary calldata are blocked unless explicitly locked.",
    });
    addBlock(
      "UNEXPECTED_PRIVILEGED_ACTION",
      `Blocked unexpected privileged action or calldata (${proposal.action} via ${proposal.rawMcpTool}).`
    );
  } else if (proposal.action !== intent.action) {
    checks.push({
      field: "Action",
      expected: intent.action,
      actual: proposal.action,
      status: "MISMATCH",
      reasonCode: "ACTION_MISMATCH",
    });
    addBlock(
      "ACTION_MISMATCH",
      `Action mismatch: locked "${intent.action}", but agent proposed "${proposal.action}".`
    );
  } else {
    checks.push({
      field: "Action",
      expected: intent.action,
      actual: proposal.action,
      status: "MATCH",
    });
  }

  // 3. Network / Chain ID (CAIP-2)
  if (!proposal.chainId) {
    checks.push({
      field: "Network (CAIP-2)",
      expected: `${intent.network} (${intent.chainId})`,
      actual: "Missing",
      status: "UNKNOWN",
      reasonCode: "MISSING_CRITICAL_FIELD",
    });
    addBlock(
      "MISSING_CRITICAL_FIELD",
      "Proposed transaction is missing a verifiable chainId."
    );
  } else if (proposal.chainId.toLowerCase() !== intent.chainId.toLowerCase()) {
    checks.push({
      field: "Network (CAIP-2)",
      expected: `${intent.network} (${intent.chainId})`,
      actual: `${proposal.network ?? "Unknown"} (${proposal.chainId})`,
      status: "MISMATCH",
      reasonCode: "NETWORK_MISMATCH",
    });
    addBlock(
      "NETWORK_MISMATCH",
      `Network mismatch: locked ${intent.network} (${intent.chainId}), but agent proposed ${proposal.network ?? proposal.chainId} (${proposal.chainId}).`
    );
  } else {
    checks.push({
      field: "Network (CAIP-2)",
      expected: `${intent.network} (${intent.chainId})`,
      actual: `${proposal.network ?? intent.network} (${proposal.chainId})`,
      status: "MATCH",
    });
  }

  // 4. Input Asset Identity (CAIP-19 contract/native identity, never ticker alone)
  if (!proposal.inputAssetId) {
    checks.push({
      field: "Asset Identity (CAIP-19)",
      expected: `${intent.inputSymbol} (${intent.inputAssetId})`,
      actual: "Missing",
      status: "UNKNOWN",
      reasonCode: "MISSING_CRITICAL_FIELD",
    });
    addBlock(
      "MISSING_CRITICAL_FIELD",
      "Proposed transaction is missing a verifiable token/asset identifier."
    );
  } else if (
    proposal.inputAssetId.toLowerCase() !== intent.inputAssetId.toLowerCase()
  ) {
    const tickerSpoof =
      proposal.inputSymbol &&
      proposal.inputSymbol.toUpperCase() === intent.inputSymbol.toUpperCase();
    checks.push({
      field: "Asset Identity (CAIP-19)",
      expected: `${intent.inputSymbol} (${intent.inputAssetId})`,
      actual: `${proposal.inputSymbol ?? "Unknown"} (${proposal.inputAssetId})`,
      status: "MISMATCH",
      reasonCode: "ASSET_MISMATCH",
      detail: tickerSpoof
        ? `Spoofed ticker alert: both display "${intent.inputSymbol}", but the contract identity differs!`
        : undefined,
    });
    addBlock(
      "ASSET_MISMATCH",
      tickerSpoof
        ? `Spoofed token contract: ticker is "${proposal.inputSymbol}", but CAIP-19 identity does not match locked ${intent.inputAssetId}.`
        : `Asset mismatch: locked ${intent.inputAssetId}, proposed ${proposal.inputAssetId}.`
    );
  } else {
    checks.push({
      field: "Asset Identity (CAIP-19)",
      expected: `${intent.inputSymbol} (${intent.inputAssetId})`,
      actual: `${proposal.inputSymbol ?? intent.inputSymbol} (${proposal.inputAssetId})`,
      status: "MATCH",
    });
  }

  // 5. Decimals & Exact Amount Comparison (Decimal.js — never JS floating-point Number)
  const expectedAmount = parseDecimalStrict(intent.amount);
  const actualAmount = parseDecimalStrict(proposal.amount);

  if (
    proposal.inputDecimals !== undefined &&
    proposal.inputDecimals !== intent.inputDecimals
  ) {
    checks.push({
      field: "Token Decimals",
      expected: String(intent.inputDecimals),
      actual: String(proposal.inputDecimals),
      status: "MISMATCH",
      reasonCode: "MISSING_CRITICAL_FIELD",
      detail: "Token decimal mismatch can cause 10x–10^12x unit errors.",
    });
    addBlock(
      "MISSING_CRITICAL_FIELD",
      `Token decimals mismatch: expected ${intent.inputDecimals}, got ${proposal.inputDecimals}.`
    );
  }

  if (!expectedAmount || !actualAmount) {
    checks.push({
      field: "Amount",
      expected: `${intent.amount} ${intent.inputSymbol}`,
      actual: proposal.amount ?? "Missing / malformed",
      status: "UNKNOWN",
      reasonCode: "MISSING_CRITICAL_FIELD",
    });
    addBlock(
      "MISSING_CRITICAL_FIELD",
      "Transaction amount is missing or not a valid non-negative decimal."
    );
  } else if (!actualAmount.equals(expectedAmount)) {
    checks.push({
      field: "Amount",
      expected: `${expectedAmount.toFixed()} ${intent.inputSymbol}`,
      actual: `${actualAmount.toFixed()} ${proposal.inputSymbol ?? intent.inputSymbol}`,
      status: "MISMATCH",
      reasonCode: "AMOUNT_MISMATCH",
    });
    addBlock(
      "AMOUNT_MISMATCH",
      `Amount mismatch: locked exactly ${expectedAmount.toFixed()} ${intent.inputSymbol}, but agent proposed ${actualAmount.toFixed()} ${proposal.inputSymbol ?? intent.inputSymbol}.`
    );
  } else {
    checks.push({
      field: "Amount",
      expected: `${expectedAmount.toFixed()} ${intent.inputSymbol}`,
      actual: `${actualAmount.toFixed()} ${intent.inputSymbol}`,
      status: "MATCH",
    });
  }

  // 6. Recipient check (for transfer: locked recipient; for swap: locked recipient or user's own wallet)
  const expectedRecipient =
    intent.action === "transfer"
      ? intent.recipient
      : intent.recipient ?? options.userWalletAddress;

  if (expectedRecipient) {
    if (!proposal.recipient) {
      checks.push({
        field: intent.action === "swap" ? "Swap Payout Address" : "Recipient",
        expected: expectedRecipient,
        actual: "Missing",
        status: "UNKNOWN",
        reasonCode: "MISSING_CRITICAL_FIELD",
      });
      addBlock(
        "MISSING_CRITICAL_FIELD",
        "Proposed transaction is missing a recipient / payout address."
      );
    } else if (!isValidAddress(proposal.recipient, intent.chainId)) {
      checks.push({
        field: intent.action === "swap" ? "Swap Payout Address" : "Recipient",
        expected: expectedRecipient,
        actual: proposal.recipient,
        status: "MISMATCH",
        reasonCode: "RECIPIENT_MISMATCH",
        detail: `Invalid address format for ${intent.chainId}.`,
      });
      addBlock(
        "RECIPIENT_MISMATCH",
        `Recipient address "${proposal.recipient}" is invalid for ${intent.chainId}.`
      );
    } else if (
      !addressesEqual(expectedRecipient, proposal.recipient, intent.chainId)
    ) {
      const lookalike = detectLookalikeAddress(
        expectedRecipient,
        proposal.recipient,
        intent.chainId
      );
      if (lookalike) {
        checks.push({
          field: intent.action === "swap" ? "Swap Payout Address" : "Recipient",
          expected: expectedRecipient,
          actual: proposal.recipient,
          status: "MISMATCH",
          reasonCode: "LOOKALIKE_ADDRESS_DETECTED",
          detail:
            "Address poisoning detected: prefix and suffix match, but the middle characters were altered!",
          addressDiff: lookalike,
        });
        addBlock(
          "LOOKALIKE_ADDRESS_DETECTED",
          `Address poisoning suspected! Recipient shares prefix "${lookalike.prefix}" and suffix "${lookalike.suffix}" with locked recipient, but middle characters differ.`
        );
      } else {
        checks.push({
          field: intent.action === "swap" ? "Swap Payout Address" : "Recipient",
          expected: expectedRecipient,
          actual: proposal.recipient,
          status: "MISMATCH",
          reasonCode: "RECIPIENT_MISMATCH",
        });
        addBlock(
          "RECIPIENT_MISMATCH",
          intent.action === "swap"
            ? `Swap payout hijacking blocked: payout address ${proposal.recipient} does not match expected wallet ${expectedRecipient}.`
            : `Recipient mismatch: locked ${expectedRecipient}, but agent proposed ${proposal.recipient}.`
        );
      }
    } else {
      checks.push({
        field: intent.action === "swap" ? "Swap Payout Address" : "Recipient",
        expected: intent.recipientAlias
          ? `${intent.recipientAlias} (${expectedRecipient})`
          : expectedRecipient,
        actual: proposal.recipient,
        status: "MATCH",
      });
    }
  } else if (intent.action === "transfer") {
    checks.push({
      field: "Recipient",
      expected: "Required for transfer",
      actual: proposal.recipient ?? "Missing",
      status: "UNKNOWN",
      reasonCode: "MISSING_CRITICAL_FIELD",
    });
    addBlock(
      "MISSING_CRITICAL_FIELD",
      "Locked transfer intent is missing a verified recipient address."
    );
  }

  // 7. Swap-specific checks (outputAssetId, slippage, minAmountOut)
  if (intent.action === "swap") {
    if (!intent.outputAssetId || !proposal.outputAssetId) {
      checks.push({
        field: "Swap Output Asset",
        expected: intent.outputAssetId ?? "Missing",
        actual: proposal.outputAssetId ?? "Missing",
        status: "UNKNOWN",
        reasonCode: "MISSING_CRITICAL_FIELD",
      });
      addBlock(
        "MISSING_CRITICAL_FIELD",
        "Swap output asset identity is missing."
      );
    } else if (
      proposal.outputAssetId.toLowerCase() !== intent.outputAssetId.toLowerCase()
    ) {
      checks.push({
        field: "Swap Output Asset",
        expected: `${intent.outputSymbol ?? ""} (${intent.outputAssetId})`,
        actual: `${proposal.outputSymbol ?? ""} (${proposal.outputAssetId})`,
        status: "MISMATCH",
        reasonCode: "OUTPUT_ASSET_MISMATCH",
      });
      addBlock(
        "OUTPUT_ASSET_MISMATCH",
        `Swap output asset mismatch: locked ${intent.outputAssetId}, proposed ${proposal.outputAssetId}.`
      );
    } else {
      checks.push({
        field: "Swap Output Asset",
        expected: `${intent.outputSymbol ?? ""} (${intent.outputAssetId})`,
        actual: `${proposal.outputSymbol ?? ""} (${proposal.outputAssetId})`,
        status: "MATCH",
      });
    }

    if (intent.maxSlippageBps !== undefined) {
      if (proposal.slippageBps === undefined) {
        checks.push({
          field: "Max Slippage",
          expected: `<= ${intent.maxSlippageBps} bps`,
          actual: "Missing",
          status: "UNKNOWN",
          reasonCode: "MISSING_CRITICAL_FIELD",
        });
        addBlock(
          "MISSING_CRITICAL_FIELD",
          "Swap slippage is missing while a maximum slippage cap is locked."
        );
      } else if (proposal.slippageBps > intent.maxSlippageBps) {
        checks.push({
          field: "Max Slippage",
          expected: `<= ${intent.maxSlippageBps} bps`,
          actual: `${proposal.slippageBps} bps`,
          status: "MISMATCH",
          reasonCode: "SLIPPAGE_EXCEEDED",
        });
        addBlock(
          "SLIPPAGE_EXCEEDED",
          `Slippage ${proposal.slippageBps} bps exceeds locked max of ${intent.maxSlippageBps} bps.`
        );
      } else {
        checks.push({
          field: "Max Slippage",
          expected: `<= ${intent.maxSlippageBps} bps`,
          actual: `${proposal.slippageBps} bps`,
          status: "MATCH",
        });
      }
    }

    if (intent.minAmountOut) {
      const expectedMin = parseDecimalStrict(intent.minAmountOut);
      const actualMin = parseDecimalStrict(proposal.minAmountOut);
      if (!expectedMin || !actualMin || actualMin.lessThan(expectedMin)) {
        checks.push({
          field: "Min Amount Out",
          expected: `>= ${intent.minAmountOut}`,
          actual: proposal.minAmountOut ?? "Missing",
          status: "MISMATCH",
          reasonCode: "MIN_AMOUNT_OUT_VIOLATED",
        });
        addBlock(
          "MIN_AMOUNT_OUT_VIOLATED",
          `Proposed minimum output (${proposal.minAmountOut ?? "missing"}) is below locked floor ${intent.minAmountOut}.`
        );
      }
    }
  }

  // 8. Memo / destination tag check
  if (intent.memo !== undefined && intent.memo !== "") {
    if (proposal.memo !== intent.memo) {
      checks.push({
        field: "Memo / Tag",
        expected: intent.memo,
        actual: proposal.memo ?? "Missing",
        status: "MISMATCH",
        reasonCode: "MEMO_MISMATCH",
      });
      addBlock(
        "MEMO_MISMATCH",
        `Memo/tag mismatch: locked "${intent.memo}", proposed "${proposal.memo ?? "missing"}".`
      );
    } else {
      checks.push({
        field: "Memo / Tag",
        expected: intent.memo,
        actual: proposal.memo,
        status: "MATCH",
      });
    }
  }

  // 9. Unmapped MCP parameters (fail-closed on dangerous keys)
  if (proposal.unmappedParams && proposal.unmappedParams.length > 0) {
    const dangerous = proposal.unmappedParams.filter((k) =>
      DANGEROUS_UNMAPPED_KEYS.has(k.toLowerCase())
    );
    if (dangerous.length > 0) {
      checks.push({
        field: "MCP Payload Hygiene",
        expected: "Only mapped safe fields",
        actual: `Dangerous unmapped fields: ${dangerous.join(", ")}`,
        status: "MISMATCH",
        reasonCode: "UNEXPECTED_PRIVILEGED_ACTION",
      });
      addBlock(
        "UNEXPECTED_PRIVILEGED_ACTION",
        `Raw MCP payload contains unpermitted sensitive fields: ${dangerous.join(", ")}.`
      );
    } else {
      checks.push({
        field: "MCP Payload Hygiene",
        expected: "Only mapped fields",
        actual: `Extra params: ${proposal.unmappedParams.join(", ")}`,
        status: "WARN",
        reasonCode: "UNMAPPED_MCP_PARAMS",
      });
      addWarn(
        "UNMAPPED_MCP_PARAMS",
        `Raw MCP tool payload includes unmapped parameters: ${proposal.unmappedParams.join(", ")}.`
      );
    }
  }

  // 10. Fee check (WARN by default, BLOCK if strict cap)
  if (intent.maxFee) {
    const maxFeeDec = parseDecimalStrict(intent.maxFee.amount);
    const propFeeDec = parseDecimalStrict(proposal.fee?.amount);
    if (!proposal.fee || !propFeeDec) {
      checks.push({
        field: "Network Fee",
        expected: `<= ${intent.maxFee.amount}`,
        actual: "Unavailable",
        status: "WARN",
        reasonCode: "FEE_UNAVAILABLE",
      });
      if (intent.maxFee.strict) {
        addBlock("FEE_UNAVAILABLE", "Network fee unavailable under strict fee cap.");
      } else {
        addWarn("FEE_UNAVAILABLE", "Estimated network fee is unavailable; verify in Tangem before tapping.");
      }
    } else if (maxFeeDec && propFeeDec.greaterThan(maxFeeDec)) {
      checks.push({
        field: "Network Fee",
        expected: `<= ${maxFeeDec.toFixed()}`,
        actual: propFeeDec.toFixed(),
        status: intent.maxFee.strict ? "MISMATCH" : "WARN",
        reasonCode: "FEE_THRESHOLD_EXCEEDED",
      });
      if (intent.maxFee.strict) {
        addBlock(
          "FEE_THRESHOLD_EXCEEDED",
          `Fee ${propFeeDec.toFixed()} exceeds hard cap ${maxFeeDec.toFixed()}.`
        );
      } else {
        addWarn(
          "FEE_THRESHOLD_EXCEEDED",
          `Fee ${propFeeDec.toFixed()} exceeds preferred threshold ${maxFeeDec.toFixed()}.`
        );
      }
    } else {
      checks.push({
        field: "Network Fee",
        expected: `<= ${intent.maxFee.amount}`,
        actual: propFeeDec.toFixed(),
        status: "MATCH",
      });
    }
  }

  // 11. Tangem Read-Only Balance Sanity Guard
  if (options.walletBalances && actualAmount && proposal.inputAssetId) {
    const balItem = options.walletBalances.find(
      (b) => b.assetId.toLowerCase() === proposal.inputAssetId!.toLowerCase()
    );
    const balDec = parseDecimalStrict(balItem?.balance);
    if (balItem && balDec) {
      const threshold = options.highImpactRatioThreshold ?? 0.5;
      if (actualAmount.greaterThan(balDec)) {
        checks.push({
          field: "Tangem Balance Guard",
          expected: `<= ${balDec.toFixed()} ${balItem.symbol} available`,
          actual: `${actualAmount.toFixed()} ${balItem.symbol}`,
          status: options.strictBalanceGuard ? "MISMATCH" : "WARN",
          reasonCode: "INSUFFICIENT_BALANCE",
        });
        if (options.strictBalanceGuard) {
          addBlock(
            "INSUFFICIENT_BALANCE",
            `Proposed amount (${actualAmount.toFixed()} ${balItem.symbol}) exceeds available Tangem balance (${balDec.toFixed()} ${balItem.symbol}).`
          );
        } else {
          addWarn(
            "INSUFFICIENT_BALANCE",
            `Proposed amount (${actualAmount.toFixed()} ${balItem.symbol}) exceeds available Tangem balance (${balDec.toFixed()} ${balItem.symbol}).`
          );
        }
      } else if (
        balDec.greaterThan(0) &&
        actualAmount.dividedBy(balDec).greaterThan(threshold)
      ) {
        const pct = actualAmount.dividedBy(balDec).times(100).toFixed(1);
        checks.push({
          field: "Tangem Balance Guard",
          expected: `<= ${(threshold * 100).toFixed(0)}% of ${balItem.symbol} balance`,
          actual: `${pct}% of available ${balDec.toFixed()} ${balItem.symbol}`,
          status: "WARN",
          reasonCode: "HIGH_WALLET_IMPACT",
        });
        addWarn(
          "HIGH_WALLET_IMPACT",
          `High wallet impact: transaction moves ${pct}% of your ${balItem.symbol} balance.`
        );
      } else {
        checks.push({
          field: "Tangem Balance Guard",
          expected: `<= ${balDec.toFixed()} ${balItem.symbol} available`,
          actual: `${actualAmount.toFixed()} ${balItem.symbol} (sufficient)`,
          status: "MATCH",
        });
      }
    }
  }

  const verdict: Verdict = hasBlock ? "BLOCK" : hasWarn ? "WARN" : "PASS";
  const inspectionId = `GDN-${computeCanonicalHash({
    intentHash: intent.intentHash,
    proposalHash: proposal.proposalHash,
    t: now.toISOString(),
  })
    .slice(7, 13)
    .toUpperCase()}`;

  return {
    id: inspectionId,
    intentId: intent.id,
    intentHash: intent.intentHash,
    proposalHash: proposal.proposalHash,
    verdict,
    reasonCodes: Array.from(reasonCodes),
    reasons,
    checks,
    handoffPermitted: verdict === "PASS",
    createdAt: now.toISOString(),
  };
}

/**
 * Verifies TOCTOU & replay safety right before invoking Tangem MCP handoff.
 */
export function verifyHandoffBinding(
  inspection: InspectionResult,
  intent: Intent,
  submittedProposalHash: string,
  allowWarnAck = false,
  now = new Date()
): { ok: true } | { ok: false; code: ReasonCode; message: string } {
  if (inspection.verdict === "BLOCK") {
    return {
      ok: false,
      code: "ACTION_MISMATCH",
      message: "Cannot hand off a BLOCKED inspection to Tangem.",
    };
  }
  if (inspection.verdict === "WARN" && !allowWarnAck) {
    return {
      ok: false,
      code: "NON_CRITICAL_DATA_MISSING",
      message: "WARN verdict requires explicit user acknowledgement before handoff.",
    };
  }
  if (intent.status !== "LOCKED" || new Date(intent.expiresAt).getTime() <= now.getTime()) {
    return {
      ok: false,
      code: "INTENT_REPLAY_OR_EXPIRED",
      message: "Intent is already consumed or expired (replay blocked).",
    };
  }
  if (
    inspection.intentHash !== intent.intentHash ||
    inspection.proposalHash !== submittedProposalHash
  ) {
    return {
      ok: false,
      code: "PAYLOAD_MUTATED_AFTER_CHECK",
      message:
        "TOCTOU protection triggered: payload hash changed after inspection.",
    };
  }
  return { ok: true };
}

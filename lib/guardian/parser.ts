import type { Intent, TrustedContact } from "../../types/guardian.ts";
import {
  DEFAULT_TRUSTED_CONTACTS,
  findAssetBySymbolAndNetwork,
  resolveTrustedContact,
} from "./contacts.ts";
import { computeIntentHash } from "./engine.ts";

export type ParseResult =
  | { ok: true; draft: Omit<Intent, "intentHash" | "status"> }
  | { ok: false; error: string };

/**
 * Deterministic natural-language intent extractor for the MVP.
 * Never invents addresses: recipients must be an explicit valid address or a TrustedContact alias.
 */
export function parseInstructionToDraft(
  instruction: string,
  contacts: TrustedContact[] = DEFAULT_TRUSTED_CONTACTS,
  ttlMinutes = 5
): ParseResult {
  const text = instruction.trim();
  if (!text) {
    return { ok: false, error: "Enter a transaction instruction first." };
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60_000).toISOString();
  const id = `INT-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  // Pattern 1: Transfer — "Send 20 USDC to Alice on Base"
  const transferRe =
    /(?:send|transfer|pay)\s+(\d+(?:\.\d+)?)\s+([a-zA-Z0-9.]+)\s+to\s+([a-zA-Z0-9._-]+|0x[a-fA-F0-9]{40})\s+on\s+([a-zA-Z0-9\s-]+?)(?:\s+memo\s+([a-zA-Z0-9_-]+))?\.?$/i;
  const tMatch = text.match(transferRe);
  if (tMatch) {
    const [, amount, symbol, rawRecipient, rawNetwork, memo] = tMatch;
    const asset = findAssetBySymbolAndNetwork(symbol, rawNetwork);
    if (!asset) {
      return {
        ok: false,
        error: `Could not resolve verified asset "${symbol}" on network "${rawNetwork}". Try USDC or ETH on Base or Ethereum.`,
      };
    }

    const contact = resolveTrustedContact(rawRecipient, contacts);
    let recipient: string | undefined;
    let recipientAlias: string | undefined;

    if (contact) {
      recipient = contact.address;
      recipientAlias = contact.alias;
    } else if (/^0x[a-fA-F0-9]{40}$/.test(rawRecipient)) {
      recipient = rawRecipient;
    } else {
      return {
        ok: false,
        error: `Unknown recipient "${rawRecipient}". Guardian never invents addresses — add them to Trusted Contacts or paste a full address.`,
      };
    }

    return {
      ok: true,
      draft: {
        id,
        rawInstruction: text,
        expiresAt,
        action: "transfer",
        chainId: asset.chainId,
        network: asset.network,
        inputAssetId: asset.assetId,
        inputSymbol: asset.symbol,
        inputDecimals: asset.decimals,
        amount,
        recipient,
        recipientAlias,
        memo: memo || undefined,
      },
    };
  }

  // Pattern 2: Swap — "Swap 50 USDC to ETH on Base max 0.5% slippage"
  const swapRe =
    /swap\s+(\d+(?:\.\d+)?)\s+([a-zA-Z0-9.]+)\s+(?:to|for)\s+([a-zA-Z0-9.]+)\s+on\s+([a-zA-Z0-9\s-]+?)(?:\s+max\s+(\d+(?:\.\d+)?)%?\s*slippage)?\.?$/i;
  const sMatch = text.match(swapRe);
  if (sMatch) {
    const [, amount, inSym, outSym, rawNetwork, slippagePct] = sMatch;
    const inAsset = findAssetBySymbolAndNetwork(inSym, rawNetwork);
    const outAsset = findAssetBySymbolAndNetwork(outSym, rawNetwork);
    if (!inAsset || !outAsset) {
      return {
        ok: false,
        error: `Could not resolve verified swap pair ${inSym} -> ${outSym} on "${rawNetwork}".`,
      };
    }
    const maxSlippageBps = slippagePct
      ? Math.round(parseFloat(slippagePct) * 100)
      : 50; // default 0.5%

    return {
      ok: true,
      draft: {
        id,
        rawInstruction: text,
        expiresAt,
        action: "swap",
        chainId: inAsset.chainId,
        network: inAsset.network,
        inputAssetId: inAsset.assetId,
        inputSymbol: inAsset.symbol,
        inputDecimals: inAsset.decimals,
        amount,
        outputAssetId: outAsset.assetId,
        outputSymbol: outAsset.symbol,
        maxSlippageBps,
      },
    };
  }

  return {
    ok: false,
    error:
      'Try a format like "Send 20 USDC to Alice on Base" or "Swap 50 USDC to ETH on Base max 0.5% slippage".',
  };
}

export function lockIntentDraft(
  draft: Omit<Intent, "intentHash" | "status">,
  now = new Date()
): Intent {
  const locked: Omit<Intent, "intentHash" | "status"> = {
    ...draft,
    lockedAt: now.toISOString(),
  };
  return {
    ...locked,
    status: "LOCKED",
    intentHash: computeIntentHash(locked),
  };
}

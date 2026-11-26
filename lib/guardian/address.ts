import type { AddressDiffHighlight, ChainNamespace } from "../../types/guardian.ts";

export function getChainNamespace(chainId?: string): ChainNamespace | "unknown" {
  if (!chainId) return "unknown";
  if (chainId.startsWith("eip155:")) return "eip155";
  if (chainId.startsWith("solana:")) return "solana";
  if (chainId.startsWith("bip122:")) return "bip122";
  return "unknown";
}

export function isValidAddress(address: string, chainId?: string): boolean {
  const trimmed = address.trim();
  if (!trimmed) return false;
  const ns = getChainNamespace(chainId);
  if (ns === "eip155") {
    return /^0x[0-9a-fA-F]{40}$/.test(trimmed);
  }
  if (ns === "solana") {
    return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed);
  }
  if (ns === "bip122") {
    return /^(bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(trimmed);
  }
  // Fallback: reject obvious garbage
  return trimmed.length >= 20 && !/\s/.test(trimmed);
}

/**
 * Chain-aware address equality:
 * - EVM (eip155): case-insensitive hex comparison (after format validation)
 * - Solana / Bitcoin (Base58 / case-sensitive): exact case-sensitive comparison
 */
export function addressesEqual(
  a: string,
  b: string,
  chainId?: string
): boolean {
  const ns = getChainNamespace(chainId);
  if (ns === "eip155") {
    return a.trim().toLowerCase() === b.trim().toLowerCase();
  }
  return a.trim() === b.trim();
}

/**
 * Detects vanity / address-poisoning lookalikes where prefix and suffix match
 * (e.g. first 6 chars `0x71C4` and last 4 chars `9A21`), which fool truncated UIs.
 */
export function detectLookalikeAddress(
  expected: string,
  actual: string,
  chainId?: string
): AddressDiffHighlight | null {
  if (addressesEqual(expected, actual, chainId)) return null;

  const ns = getChainNamespace(chainId);
  const normA = ns === "eip155" ? expected.trim().toLowerCase() : expected.trim();
  const normB = ns === "eip155" ? actual.trim().toLowerCase() : actual.trim();

  if (normA.length < 14 || normB.length < 14) return null;

  let prefixLen = 0;
  const maxPrefix = Math.min(normA.length, normB.length);
  while (prefixLen < maxPrefix && normA[prefixLen] === normB[prefixLen]) {
    prefixLen++;
  }

  let suffixLen = 0;
  const maxSuffix = Math.min(normA.length - prefixLen, normB.length - prefixLen);
  while (
    suffixLen < maxSuffix &&
    normA[normA.length - 1 - suffixLen] === normB[normB.length - 1 - suffixLen]
  ) {
    suffixLen++;
  }

  // For EVM, "0x" is always shared, so require at least 4 matching hex chars after "0x" (prefixLen >= 6) AND >= 3 matching suffix chars
  const minPrefix = ns === "eip155" ? 6 : 4;
  const minSuffix = 3;

  if (prefixLen >= minPrefix && suffixLen >= minSuffix) {
    const expTrim = expected.trim();
    const actTrim = actual.trim();
    return {
      prefix: expTrim.slice(0, prefixLen),
      expectedMiddle: expTrim.slice(prefixLen, expTrim.length - suffixLen),
      actualMiddle: actTrim.slice(prefixLen, actTrim.length - suffixLen),
      suffix: expTrim.slice(expTrim.length - suffixLen),
    };
  }

  return null;
}

export function formatShortAddress(address?: string): string {
  if (!address) return "—";
  if (address.length <= 14) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

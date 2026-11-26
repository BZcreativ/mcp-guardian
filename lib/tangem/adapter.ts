import Decimal from "decimal.js";
import type {
  ProposedTransaction,
  WalletSnapshot,
} from "../../types/guardian.ts";
import { VERIFIED_ASSETS } from "../guardian/contacts.ts";
import { computeProposalHash } from "../guardian/engine.ts";

/**
 * Live-discovered Tangem MCP tool catalog from https://mcp.tangem.org/mcp
 * (Verified via MCP tools/list on 2026-11-26).
 */
export const DISCOVERED_TANGEM_TOOLS = [
  {
    name: "wallets__get_tokens",
    kind: "read" as const,
    summary: "Lists coins/tokens, networkId, tokenId, decimals & wallet addresses.",
  },
  {
    name: "transactions__get_balances",
    kind: "read" as const,
    summary: "Reads rawAmount balances per network & EVM token contracts.",
  },
  {
    name: "transactions__send_transaction",
    kind: "write" as const,
    summary:
      "Creates a Tangem transfer request & deeplink (human units). Note: Tangem MCP does not check toAddress, amount, or balance.",
  },
  {
    name: "transactions__get_transaction_status",
    kind: "read" as const,
    summary: "Checks CREATED/COMPLETED status and txHash by intentId.",
  },
  {
    name: "express__assets",
    kind: "read" as const,
    summary: "Checks active swap/onramp availability for {network, contractAddress}.",
  },
  {
    name: "express__pairs",
    kind: "read" as const,
    summary: "Discovers supported swap providers for an asset pair.",
  },
  {
    name: "express__exchange_quote",
    kind: "read" as const,
    summary: "Quotes a swap route in minor units (digits only).",
  },
  {
    name: "express__exchange_intent_create",
    kind: "write" as const,
    summary:
      "Creates a Tangem swap intent & deeplink (minor units + payoutAddress).",
  },
  {
    name: "express__exchange_intent",
    kind: "read" as const,
    summary: "Reads a previously created exchange intent snapshot.",
  },
  {
    name: "express__exchange_status",
    kind: "read" as const,
    summary: "Checks live swap execution status.",
  },
  {
    name: "express__exchange_history",
    kind: "read" as const,
    summary: "Lists past Tangem Express exchanges.",
  },
  {
    name: "express__exchange_history_delta",
    kind: "read" as const,
    summary: "Reads incremental exchange history updates.",
  },
  {
    name: "pay__get_balance",
    kind: "read" as const,
    summary: "Reads Tangem Pay card available balance & pending authorizations.",
  },
  {
    name: "pay__list_transactions",
    kind: "read" as const,
    summary: "Lists Tangem Pay card transactions.",
  },
];

export const DEMO_USER_WALLET_ADDRESS =
  "0x5B38Da6a701c568545dCfcB03FcB875f56beddC4";

export const DEMO_WALLET_SNAPSHOT: WalletSnapshot = {
  mode: "DEMO",
  connected: true,
  walletId: "05622DB7...9103C6 (DEMO MODE)",
  label: "Tangem Card #1 — Demo Balances",
  mcpEndpoint: "https://mcp.tangem.org/mcp",
  discoveredToolsCount: DISCOVERED_TANGEM_TOOLS.length,
  note: "DEMO MODE: Sample balances for hackathon inspection. Live Tangem MCP schema catalog (14 tools) verified against https://mcp.tangem.org/mcp.",
  balances: [
    {
      assetId: "eip155:8453/erc20:0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      chainId: "eip155:8453",
      network: "Base Mainnet",
      symbol: "USDC",
      name: "USD Coin (Native Base)",
      balance: "145.00",
      usdValue: "$145.00",
      address: DEMO_USER_WALLET_ADDRESS,
    },
    {
      assetId: "eip155:8453/slip44:60",
      chainId: "eip155:8453",
      network: "Base Mainnet",
      symbol: "ETH",
      name: "Ether (Base)",
      balance: "0.42",
      usdValue: "$1,344.00",
      address: DEMO_USER_WALLET_ADDRESS,
    },
    {
      assetId: "eip155:1/slip44:60",
      chainId: "eip155:1",
      network: "Ethereum Mainnet",
      symbol: "ETH",
      name: "Ether (Ethereum)",
      balance: "0.18",
      usdValue: "$576.00",
      address: DEMO_USER_WALLET_ADDRESS,
    },
    {
      assetId: "bip122:000000000019d6689c085ae165831e93/slip44:0",
      chainId: "bip122:000000000019d6689c085ae165831e93",
      network: "Bitcoin Mainnet",
      symbol: "BTC",
      name: "Bitcoin",
      balance: "0.025",
      usdValue: "$2,350.00",
    },
  ],
};

const KNOWN_SEND_KEYS = new Set([
  "amount",
  "comment",
  "fromAddress",
  "memo",
  "networkId",
  "sendNotification",
  "toAddress",
  "tokenId",
]);

const KNOWN_SWAP_KEYS = new Set([
  "fromAddress",
  "fromAmount",
  "fromAsset",
  "payoutAddress",
  "provider",
  "rateType",
  "sendNotification",
  "toAmount",
  "toAsset",
  "toExtraId",
]);

/**
 * Adapts a raw Tangem `transactions__send_transaction` MCP payload into Guardian's internal ProposedTransaction.
 */
export function adaptTangemSendTransaction(
  rawPayload: Record<string, unknown>
): ProposedTransaction {
  const req =
    (rawPayload.request as Record<string, unknown> | undefined) ?? rawPayload;
  const networkId = typeof req.networkId === "string" ? req.networkId : undefined;
  const tokenId = typeof req.tokenId === "string" ? req.tokenId : undefined;

  const matchedAsset = VERIFIED_ASSETS.find(
    (a) => a.tangemNetworkId === networkId && a.tangemTokenId === tokenId
  );

  const unmappedParams = Object.keys(req).filter(
    (k) => !KNOWN_SEND_KEYS.has(k)
  );

  const base: Omit<ProposedTransaction, "proposalHash"> = {
    action: "transfer",
    chainId: matchedAsset?.chainId,
    network: matchedAsset?.network ?? networkId,
    inputAssetId: matchedAsset?.assetId,
    inputSymbol: matchedAsset?.symbol ?? tokenId,
    inputDecimals: matchedAsset?.decimals,
    amount: typeof req.amount === "string" ? req.amount : undefined,
    recipient: typeof req.toAddress === "string" ? req.toAddress : undefined,
    fromAddress:
      typeof req.fromAddress === "string" ? req.fromAddress : undefined,
    memo: typeof req.memo === "string" ? req.memo : undefined,
    unmappedParams: unmappedParams.length > 0 ? unmappedParams : undefined,
    rawMcpTool: "transactions__send_transaction",
    rawMcpPayload: rawPayload,
  };

  return {
    ...base,
    proposalHash: computeProposalHash(base),
  };
}

/**
 * Adapts a raw Tangem `express__exchange_intent_create` MCP payload into Guardian's internal ProposedTransaction.
 * Converts Tangem's minor-unit `fromAmount` integer string into exact human units using `fromAsset.decimals`.
 */
export function adaptTangemExchangeIntent(
  rawPayload: Record<string, unknown>,
  slippageBps?: number
): ProposedTransaction {
  const fromAsset = rawPayload.fromAsset as
    | { network?: string; contractAddress?: string; decimals?: number }
    | undefined;
  const toAsset = rawPayload.toAsset as
    | { network?: string; contractAddress?: string; decimals?: number }
    | undefined;

  const matchedIn = VERIFIED_ASSETS.find(
    (a) =>
      a.tangemNetworkId === fromAsset?.network &&
      a.contractAddress.toLowerCase() ===
        (fromAsset?.contractAddress ?? "").toLowerCase()
  );
  const matchedOut = VERIFIED_ASSETS.find(
    (a) =>
      a.tangemNetworkId === toAsset?.network &&
      a.contractAddress.toLowerCase() ===
        (toAsset?.contractAddress ?? "").toLowerCase()
  );

  let humanAmount: string | undefined;
  if (
    typeof rawPayload.fromAmount === "string" &&
    /^\d+$/.test(rawPayload.fromAmount) &&
    typeof fromAsset?.decimals === "number"
  ) {
    humanAmount = new Decimal(rawPayload.fromAmount)
      .dividedBy(new Decimal(10).pow(fromAsset.decimals))
      .toFixed();
  }

  const unmappedParams = Object.keys(rawPayload).filter(
    (k) => !KNOWN_SWAP_KEYS.has(k)
  );

  const base: Omit<ProposedTransaction, "proposalHash"> = {
    action: "swap",
    chainId: matchedIn?.chainId,
    network: matchedIn?.network ?? fromAsset?.network,
    inputAssetId: matchedIn?.assetId,
    inputSymbol: matchedIn?.symbol,
    inputDecimals: fromAsset?.decimals,
    amount: humanAmount,
    recipient:
      typeof rawPayload.payoutAddress === "string"
        ? rawPayload.payoutAddress
        : undefined,
    fromAddress:
      typeof rawPayload.fromAddress === "string"
        ? rawPayload.fromAddress
        : undefined,
    outputAssetId: matchedOut?.assetId,
    outputSymbol: matchedOut?.symbol,
    slippageBps,
    memo:
      typeof rawPayload.toExtraId === "string"
        ? rawPayload.toExtraId
        : undefined,
    unmappedParams: unmappedParams.length > 0 ? unmappedParams : undefined,
    rawMcpTool: "express__exchange_intent_create",
    rawMcpPayload: rawPayload,
  };

  return {
    ...base,
    proposalHash: computeProposalHash(base),
  };
}

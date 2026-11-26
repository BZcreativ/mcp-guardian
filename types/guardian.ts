export type ChainNamespace = "eip155" | "solana" | "bip122";

export type TrustedContact = {
  id: string;
  alias: string;
  chainNamespace: ChainNamespace;
  address: string;
  note?: string;
  verifiedAt: string;
};

export type AssetInfo = {
  assetId: string; // CAIP-19
  chainId: string; // CAIP-2
  network: string;
  tangemNetworkId: string;
  tangemTokenId: string;
  symbol: string;
  name: string;
  contractAddress: string; // "0" for native coin
  decimals: number;
  verified: boolean;
};

export type IntentStatus = "DRAFT" | "LOCKED" | "CONSUMED" | "EXPIRED";

export type Intent = {
  id: string;
  rawInstruction: string;
  status: IntentStatus;
  intentHash: string;
  lockedAt?: string;
  expiresAt: string;
  action: "transfer" | "swap";
  chainId: string; // CAIP-2 e.g. "eip155:8453"
  network: string;
  inputAssetId: string; // CAIP-19
  inputSymbol: string;
  inputDecimals: number;
  amount: string; // exact decimal string in human units
  recipient?: string;
  recipientAlias?: string;
  outputAssetId?: string;
  outputSymbol?: string;
  minAmountOut?: string;
  maxSlippageBps?: number;
  memo?: string;
  maxFee?: {
    amount: string;
    assetId: string;
    strict?: boolean;
  };
};

export type ProposedAction =
  | "transfer"
  | "swap"
  | "approve"
  | "permit"
  | "unknown";

export type ProposedTransaction = {
  action: ProposedAction;
  chainId?: string;
  network?: string;
  inputAssetId?: string;
  inputSymbol?: string;
  inputDecimals?: number;
  amount?: string; // exact decimal string in human units (normalized by adapter)
  recipient?: string;
  fromAddress?: string;
  outputAssetId?: string;
  outputSymbol?: string;
  minAmountOut?: string;
  slippageBps?: number;
  memo?: string;
  fee?: {
    amount: string;
    assetId: string;
  };
  hasArbitraryCalldata?: boolean;
  unmappedParams?: string[];
  rawMcpTool: string;
  rawMcpPayload?: Record<string, unknown>;
  proposalHash: string;
};

export type Verdict = "PASS" | "WARN" | "BLOCK";

export type ReasonCode =
  | "ACTION_MISMATCH"
  | "UNEXPECTED_PRIVILEGED_ACTION"
  | "AMOUNT_MISMATCH"
  | "RECIPIENT_MISMATCH"
  | "LOOKALIKE_ADDRESS_DETECTED"
  | "NETWORK_MISMATCH"
  | "ASSET_MISMATCH"
  | "OUTPUT_ASSET_MISMATCH"
  | "MIN_AMOUNT_OUT_VIOLATED"
  | "MEMO_MISMATCH"
  | "MISSING_CRITICAL_FIELD"
  | "SLIPPAGE_EXCEEDED"
  | "INTENT_REPLAY_OR_EXPIRED"
  | "PAYLOAD_MUTATED_AFTER_CHECK"
  | "INSUFFICIENT_BALANCE"
  | "HIGH_WALLET_IMPACT"
  | "UNVERIFIED_RECIPIENT"
  | "FEE_THRESHOLD_EXCEEDED"
  | "FEE_UNAVAILABLE"
  | "UNMAPPED_MCP_PARAMS"
  | "NON_CRITICAL_DATA_MISSING";

export type AddressDiffHighlight = {
  prefix: string;
  expectedMiddle: string;
  actualMiddle: string;
  suffix: string;
};

export type FieldCheck = {
  field: string;
  expected?: string;
  actual?: string;
  status: "MATCH" | "MISMATCH" | "WARN" | "UNKNOWN";
  reasonCode?: ReasonCode;
  detail?: string;
  addressDiff?: AddressDiffHighlight;
};

export type InspectionResult = {
  id: string;
  intentId: string;
  intentHash: string;
  proposalHash: string;
  verdict: Verdict;
  reasonCodes: ReasonCode[];
  reasons: string[];
  checks: FieldCheck[];
  handoffPermitted: boolean;
  createdAt: string;
};

export type AuditReceipt = {
  id: string;
  createdAt: string;
  rawInstruction: string;
  intent: Intent;
  proposal: ProposedTransaction;
  inspection: InspectionResult;
  tangemSubmitted: boolean;
  tangemIntentId?: string;
  tangemDeeplink?: string;
  mode: "DEMO" | "LIVE_MCP";
};

export type WalletBalanceItem = {
  assetId: string;
  chainId: string;
  network: string;
  symbol: string;
  name: string;
  balance: string; // exact decimal string
  usdValue?: string;
  address?: string;
};

export type WalletSnapshot = {
  mode: "DEMO" | "LIVE_MCP";
  connected: boolean;
  walletId: string;
  label: string;
  mcpEndpoint: string;
  discoveredToolsCount: number;
  balances: WalletBalanceItem[];
  note: string;
};

export type DemoScenario = {
  id: string;
  tag: string;
  title: string;
  subtitle: string;
  expectedVerdict: Verdict;
  instruction: string;
  proposal: Omit<ProposedTransaction, "proposalHash">;
};

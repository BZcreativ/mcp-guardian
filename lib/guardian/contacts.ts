import type { AssetInfo, TrustedContact } from "../../types/guardian.ts";

export const DEFAULT_TRUSTED_CONTACTS: TrustedContact[] = [
  {
    id: "contact-alice",
    alias: "Alice",
    chainNamespace: "eip155",
    address: "0x71C4e8a9B2F4D60E31aC8b57d2948E01f3A29A21",
    note: "Verified friend (Base / EVM)",
    verifiedAt: "2026-11-20T10:00:00Z",
  },
  {
    id: "contact-bob",
    alias: "Bob",
    chainNamespace: "eip155",
    address: "0x3a9F10cE82D7412bB6f4A2E80c55dB491C22E810",
    note: "Contractor wallet",
    verifiedAt: "2026-11-21T14:30:00Z",
  },
  {
    id: "contact-treasury",
    alias: "Treasury",
    chainNamespace: "eip155",
    address: "0x90bF6722E14a8C9B71dE4039a2A7510f8E4c3012",
    note: "Multisig cold storage",
    verifiedAt: "2026-11-22T09:15:00Z",
  },
];

export const VERIFIED_ASSETS: AssetInfo[] = [
  {
    assetId: "eip155:8453/erc20:0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    chainId: "eip155:8453",
    network: "Base Mainnet",
    tangemNetworkId: "base",
    tangemTokenId: "usd-coin",
    symbol: "USDC",
    name: "USD Coin (Native Base)",
    contractAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    decimals: 6,
    verified: true,
  },
  {
    assetId: "eip155:8453/slip44:60",
    chainId: "eip155:8453",
    network: "Base Mainnet",
    tangemNetworkId: "base",
    tangemTokenId: "ethereum",
    symbol: "ETH",
    name: "Ether (Base)",
    contractAddress: "0",
    decimals: 18,
    verified: true,
  },
  {
    assetId: "eip155:1/erc20:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    chainId: "eip155:1",
    network: "Ethereum Mainnet",
    tangemNetworkId: "ethereum",
    tangemTokenId: "usd-coin",
    symbol: "USDC",
    name: "USD Coin (Ethereum)",
    contractAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    decimals: 6,
    verified: true,
  },
  {
    assetId: "eip155:1/slip44:60",
    chainId: "eip155:1",
    network: "Ethereum Mainnet",
    tangemNetworkId: "ethereum",
    tangemTokenId: "ethereum",
    symbol: "ETH",
    name: "Ether (Ethereum)",
    contractAddress: "0",
    decimals: 18,
    verified: true,
  },
  {
    assetId: "bip122:000000000019d6689c085ae165831e93/slip44:0",
    chainId: "bip122:000000000019d6689c085ae165831e93",
    network: "Bitcoin Mainnet",
    tangemNetworkId: "bitcoin",
    tangemTokenId: "bitcoin",
    symbol: "BTC",
    name: "Bitcoin",
    contractAddress: "0",
    decimals: 8,
    verified: true,
  },
];

export const SPOOFED_BASE_USDC_ASSET_ID =
  "eip155:8453/erc20:0x999989fCD6eDb6E08f4c7C32D4f71b54bdA02DEAD";

export function findAssetBySymbolAndNetwork(
  symbol: string,
  networkQuery: string
): AssetInfo | undefined {
  const sym = symbol.trim().toUpperCase();
  const net = networkQuery.trim().toLowerCase();
  return VERIFIED_ASSETS.find(
    (a) =>
      a.symbol.toUpperCase() === sym &&
      (a.tangemNetworkId === net ||
        a.network.toLowerCase().includes(net) ||
        a.chainId.toLowerCase() === net)
  );
}

export function findAssetById(assetId: string): AssetInfo | undefined {
  return VERIFIED_ASSETS.find(
    (a) => a.assetId.toLowerCase() === assetId.toLowerCase()
  );
}

export function resolveTrustedContact(
  aliasOrAddress: string,
  contacts: TrustedContact[] = DEFAULT_TRUSTED_CONTACTS
): TrustedContact | undefined {
  const q = aliasOrAddress.trim().toLowerCase();
  return contacts.find(
    (c) => c.alias.toLowerCase() === q || c.address.toLowerCase() === q
  );
}

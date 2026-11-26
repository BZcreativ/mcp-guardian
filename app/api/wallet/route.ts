import { NextResponse } from "next/server";
import Decimal from "decimal.js";
import type { WalletBalanceItem, WalletSnapshot } from "@/types/guardian";
import {
  DEMO_WALLET_SNAPSHOT,
  DISCOVERED_TANGEM_TOOLS,
} from "@/lib/tangem/adapter";
import { TANGEM_MCP_ENDPOINT, TangemMcpClient } from "@/lib/tangem/client";
import {
  getPublicAppOrigin,
  getServerTangemAccessToken,
} from "@/lib/tangem/oauth";
import { VERIFIED_ASSETS } from "@/lib/guardian/contacts";

export async function GET(request: Request) {
  const oauthReady = Boolean(getPublicAppOrigin(request));
  const token = await getServerTangemAccessToken();

  if (token) {
    try {
      const client = new TangemMcpClient(token);
      const tokensResp = await client.getTokens();
      const balances: WalletBalanceItem[] = [];

      for (const t of tokensResp.tokens ?? []) {
        const matched = VERIFIED_ASSETS.find(
          (a) =>
            a.tangemNetworkId === t.networkId &&
            (a.tangemTokenId === t.tokenId ||
              (t.contractAddress &&
                a.contractAddress.toLowerCase() ===
                  t.contractAddress.toLowerCase()))
        );
        const primaryAddr = t.addresses?.[0];
        let balanceStr = primaryAddr ? "—" : "Address not shared in Tangem app";

        if (primaryAddr) {
          try {
            const balResp = await client.getBalances({
              networkId: t.networkId,
              walletAddress: primaryAddr,
              tokens: t.contractAddress
                ? [{ contractAddress: t.contractAddress, decimals: t.decimals }]
                : [],
            });
            const raw = t.contractAddress
              ? balResp.tokens?.[0]?.rawAmount ?? balResp.balances?.[1]?.rawAmount
              : balResp.native?.rawAmount ?? balResp.balances?.[0]?.rawAmount;
            if (typeof raw === "string" && /^\d+$/.test(raw)) {
              balanceStr = new Decimal(raw)
                .dividedBy(new Decimal(10).pow(t.decimals))
                .toFixed();
            }
          } catch {
            balanceStr = "Balance unavailable";
          }
        }

        balances.push({
          assetId:
            matched?.assetId ??
            `tangem:${t.networkId}/${t.contractAddress ?? t.tokenId ?? t.symbol}`,
          chainId: matched?.chainId ?? `tangem:${t.networkId}`,
          network: matched?.network ?? t.networkId,
          symbol: t.symbol,
          name: t.name,
          balance: balanceStr,
          address: primaryAddr,
        });
      }

      const shortId =
        tokensResp.walletId.length > 14
          ? `${tokensResp.walletId.slice(0, 8)}...${tokensResp.walletId.slice(-6)}`
          : tokensResp.walletId;

      const liveWallet: WalletSnapshot = {
        mode: "LIVE_MCP",
        connected: true,
        walletId: shortId,
        label: "Tangem Wallet — Live MCP",
        mcpEndpoint: TANGEM_MCP_ENDPOINT,
        discoveredToolsCount: DISCOVERED_TANGEM_TOOLS.length,
        balances,
        note: "LIVE TANGEM MCP: Real wallet metadata fetched from https://mcp.tangem.org/mcp via server-side OAuth 2.1.",
      };

      return NextResponse.json({
        wallet: liveWallet,
        tools: DISCOVERED_TANGEM_TOOLS,
        oauthReady,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Tangem MCP error";
      return NextResponse.json({
        wallet: {
          ...DEMO_WALLET_SNAPSHOT,
          note: `Live Tangem token expired or unavailable (${msg}). Showing DEMO MODE fallback.`,
        },
        tools: DISCOVERED_TANGEM_TOOLS,
        oauthReady,
        liveError: msg,
      });
    }
  }

  return NextResponse.json({
    wallet: DEMO_WALLET_SNAPSHOT,
    tools: DISCOVERED_TANGEM_TOOLS,
    oauthReady,
  });
}

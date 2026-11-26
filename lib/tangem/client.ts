// Real Streamable HTTP MCP client for https://mcp.tangem.org/mcp
// Runs strictly server-side; never exposes Bearer tokens to browser bundles.

export const TANGEM_MCP_ENDPOINT = "https://mcp.tangem.org/mcp";
export const TANGEM_AUTH_SERVER = "https://authentication.tangem.org";
export const TANGEM_AUTHORIZE_URL = `${TANGEM_AUTH_SERVER}/api/v1/mcp/authorize`;
export const TANGEM_TOKEN_URL = `${TANGEM_AUTH_SERVER}/api/v1/mcp/token`;

export type TangemTokenEntry = {
  name: string;
  symbol: string;
  networkId: string;
  decimals: number;
  tokenId?: string;
  contractAddress?: string;
  addresses: string[];
};

export type TangemGetTokensResponse = {
  walletId: string;
  tokens: TangemTokenEntry[];
};

export type TangemBalanceEntry = {
  rawAmount: string | null;
  decimals?: number;
  contractAddress?: string;
};

export type TangemSendTransactionResult = {
  intentId?: string;
  deeplink?: string;
  url?: string;
  [key: string]: unknown;
};

type JsonRpcResponse = {
  jsonrpc: "2.0";
  id: number;
  result?: {
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: unknown;
    isError?: boolean;
  };
  error?: { code: number; message: string; data?: unknown };
};

async function parseMcpResponse(res: Response): Promise<JsonRpcResponse> {
  const contentType = res.headers.get("content-type") ?? "";
  const text = await res.text();

  if (contentType.includes("text/event-stream")) {
    // Parse SSE data lines and pick the last JSON-RPC message
    const dataLines = text
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim())
      .filter(Boolean);
    for (let i = dataLines.length - 1; i >= 0; i--) {
      try {
        const parsed = JSON.parse(dataLines[i]) as JsonRpcResponse;
        if (parsed.jsonrpc === "2.0") return parsed;
      } catch {
        // continue
      }
    }
    throw new Error("Could not parse SSE response from Tangem MCP.");
  }

  return JSON.parse(text) as JsonRpcResponse;
}

export class TangemMcpClient {
  private accessToken: string;
  private sessionId: string | null = null;
  private reqId = 1;

  constructor(accessToken: string) {
    this.accessToken = accessToken;
  }

  private async rpc(method: string, params: Record<string, unknown>) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${this.accessToken}`,
    };
    if (this.sessionId) {
      headers["mcp-session-id"] = this.sessionId;
    }

    const res = await fetch(TANGEM_MCP_ENDPOINT, {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: this.reqId++,
        method,
        params,
      }),
      cache: "no-store",
    });

    const sid = res.headers.get("mcp-session-id");
    if (sid) this.sessionId = sid;

    if (res.status === 401) {
      throw new Error("TANGEM_UNAUTHORIZED");
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Tangem MCP HTTP ${res.status}: ${body.slice(0, 200)}`);
    }

    const payload = await parseMcpResponse(res);
    if (payload.error) {
      throw new Error(
        `Tangem MCP RPC error (${payload.error.code}): ${payload.error.message}`
      );
    }
    return payload.result;
  }

  async initialize() {
    if (this.sessionId) return;
    await this.rpc("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "mcp-guardian", version: "0.1.0" },
    });
  }

  async callTool<T = unknown>(
    name: string,
    args: Record<string, unknown> = {}
  ): Promise<T> {
    await this.initialize();
    const result = await this.rpc("tools/call", {
      name,
      arguments: args,
    });

    if (result?.isError) {
      const msg =
        result.content?.find((c) => c.type === "text")?.text ??
        `Tool ${name} returned an error`;
      throw new Error(msg);
    }

    if (result?.structuredContent !== undefined) {
      return result.structuredContent as T;
    }

    const textBlock = result?.content?.find((c) => c.type === "text")?.text;
    if (textBlock) {
      try {
        return JSON.parse(textBlock) as T;
      } catch {
        return textBlock as unknown as T;
      }
    }

    return result as unknown as T;
  }

  async getTokens(): Promise<TangemGetTokensResponse> {
    return this.callTool<TangemGetTokensResponse>("wallets__get_tokens", {});
  }

  async getBalances(params: {
    networkId: string;
    walletAddress: string;
    tokens?: Array<{ contractAddress: string; decimals: number }>;
  }) {
    return this.callTool<{
      native?: TangemBalanceEntry;
      tokens?: TangemBalanceEntry[];
      balances?: TangemBalanceEntry[];
      [key: string]: unknown;
    }>("transactions__get_balances", { request: params });
  }

  async sendTransaction(params: {
    networkId: string;
    tokenId: string;
    fromAddress: string;
    toAddress: string;
    amount: string;
    sendNotification: boolean;
    memo?: string | null;
    comment?: string | null;
  }): Promise<TangemSendTransactionResult> {
    return this.callTool<TangemSendTransactionResult>(
      "transactions__send_transaction",
      { request: params }
    );
  }

  async getTransactionStatus(intentId: string) {
    return this.callTool<{
      status?: string;
      txHash?: string;
      [key: string]: unknown;
    }>("transactions__get_transaction_status", { intentId });
  }
}

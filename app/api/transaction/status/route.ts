import { NextResponse } from "next/server";
import { getServerTangemAccessToken } from "@/lib/tangem/oauth";
import { TangemMcpClient } from "@/lib/tangem/client";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const intentId = url.searchParams.get("intentId");
  if (!intentId) {
    return NextResponse.json(
      { error: "intentId query param is required." },
      { status: 400 }
    );
  }

  const token = await getServerTangemAccessToken();
  if (!token) {
    return NextResponse.json({
      mode: "DEMO",
      status: "CREATED",
      note: "DEMO MODE: connect a live Tangem session to poll transactions__get_transaction_status.",
    });
  }

  try {
    const client = new TangemMcpClient(token);
    const status = await client.getTransactionStatus(intentId);
    return NextResponse.json({ mode: "LIVE_MCP", ...status });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch transaction status";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

import { NextResponse } from "next/server";
import { verifyHandoffBinding } from "@/lib/guardian/engine";
import { getInspectionStore } from "@/lib/server-store";
import { getServerTangemAccessToken } from "@/lib/tangem/oauth";
import { TangemMcpClient } from "@/lib/tangem/client";
import { findAssetById } from "@/lib/guardian/contacts";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      inspectionId?: string;
      proposalHash?: string;
      allowWarnAck?: boolean;
      sendNotification?: boolean;
    };

    if (!body.inspectionId || !body.proposalHash) {
      return NextResponse.json(
        { error: "inspectionId and proposalHash are required." },
        { status: 400 }
      );
    }

    const store = getInspectionStore();
    const record = store.get(body.inspectionId);
    if (!record) {
      return NextResponse.json(
        {
          error:
            "Inspection record not found on server. Re-run inspection before handoff.",
        },
        { status: 404 }
      );
    }

    if (record.consumed) {
      return NextResponse.json(
        {
          code: "INTENT_REPLAY_OR_EXPIRED",
          error:
            "Replay blocked: this inspection has already been handed off to Tangem.",
        },
        { status: 409 }
      );
    }

    const check = verifyHandoffBinding(
      record.inspection,
      record.intent,
      body.proposalHash,
      Boolean(body.allowWarnAck)
    );

    if (!check.ok) {
      return NextResponse.json(
        { code: check.code, error: check.message },
        { status: 403 }
      );
    }

    // Attempt real Tangem MCP handoff if user has an active live OAuth session
    const token = await getServerTangemAccessToken();
    if (token && record.intent.action === "transfer") {
      const asset = findAssetById(record.intent.inputAssetId);
      const rawReq = (record.proposal.rawMcpPayload?.request ??
        record.proposal.rawMcpPayload ??
        {}) as Record<string, unknown>;

      const networkId =
        (typeof rawReq.networkId === "string" ? rawReq.networkId : undefined) ??
        asset?.tangemNetworkId;
      const tokenId =
        (typeof rawReq.tokenId === "string" ? rawReq.tokenId : undefined) ??
        asset?.tangemTokenId;
      const fromAddress =
        record.proposal.fromAddress ??
        (typeof rawReq.fromAddress === "string"
          ? rawReq.fromAddress
          : undefined);
      const toAddress = record.proposal.recipient;
      const amount = record.proposal.amount;

      if (networkId && tokenId && fromAddress && toAddress && amount) {
        try {
          const client = new TangemMcpClient(token);
          const result = await client.sendTransaction({
            networkId,
            tokenId,
            fromAddress,
            toAddress,
            amount,
            memo: record.proposal.memo ?? null,
            comment: `Verified by MCP Guardian (${record.inspection.id})`,
            sendNotification: Boolean(body.sendNotification),
          });

          // Mark single-use binding consumed only after live call succeeds
          record.consumed = true;
          record.intent = { ...record.intent, status: "CONSUMED" };

          return NextResponse.json({
            mode: "LIVE_MCP",
            submitted: true,
            tangemTool: "transactions__send_transaction",
            tangemIntentId: result.intentId ?? "live-intent",
            tangemDeeplink: result.deeplink ?? result.url ?? null,
            sendNotification: Boolean(body.sendNotification),
            note: "LIVE TANGEM MCP: Request submitted to https://mcp.tangem.org/mcp. Open the Tangem app or deeplink and tap your physical Tangem card to sign.",
          });
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "Live Tangem MCP handoff failed";
          return NextResponse.json(
            { code: "LIVE_MCP_ERROR", error: message },
            { status: 502 }
          );
        }
      }
    }

    // Consume single-use binding in DEMO MODE so replay is impossible
    record.consumed = true;
    record.intent = { ...record.intent, status: "CONSUMED" };

    const demoIntentUuid = crypto.randomUUID();
    return NextResponse.json({
      mode: "DEMO",
      submitted: true,
      tangemTool:
        record.intent.action === "swap"
          ? "express__exchange_intent_create"
          : "transactions__send_transaction",
      tangemIntentId: demoIntentUuid,
      tangemDeeplink: `tangem://mcp/intent/${demoIntentUuid}`,
      sendNotification: Boolean(body.sendNotification),
      note: "DEMO MODE handoff: simulated Tangem deeplink created after deterministic policy PASS and TOCTOU hash verification. Connect a live Tangem wallet over HTTPS to submit real requests.",
    });
  } catch {
    return NextResponse.json(
      { error: "Invalid handoff request." },
      { status: 400 }
    );
  }
}

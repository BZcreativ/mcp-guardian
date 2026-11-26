import { NextResponse } from "next/server";
import { getPublicAppOrigin } from "@/lib/tangem/oauth";

/**
 * OAuth 2.1 Client ID Metadata Document (CIMD) for Tangem MCP.
 * Tangem's authorization server fetches this HTTPS JSON URL when `client_id`
 * points to `https://<your-domain>/api/oauth/client-metadata.json`.
 */
export async function GET(request: Request) {
  const origin =
    getPublicAppOrigin(request) ?? new URL(request.url).origin;

  const clientId = `${origin}/api/oauth/client-metadata.json`;
  const redirectUri = `${origin}/api/oauth/callback`;

  return NextResponse.json(
    {
      client_id: clientId,
      client_name: "MCP Guardian (Tangem Intent Firewall)",
      client_uri: origin,
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    {
      headers: {
        "Cache-Control": "public, max-age=300",
      },
    }
  );
}

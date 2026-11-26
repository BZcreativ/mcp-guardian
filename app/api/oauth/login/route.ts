import { NextResponse } from "next/server";
import { TANGEM_AUTHORIZE_URL, TANGEM_MCP_ENDPOINT } from "@/lib/tangem/client";
import {
  generatePkcePair,
  getPublicAppOrigin,
  TANGEM_PKCE_COOKIE,
} from "@/lib/tangem/oauth";

export async function GET(request: Request) {
  const origin = getPublicAppOrigin(request);
  if (!origin) {
    return NextResponse.json(
      {
        error:
          "Tangem OAuth uses Client ID Metadata Documents (CIMD), which require a public HTTPS URL. Set NEXT_PUBLIC_APP_URL=https://... (e.g. via Vercel, ngrok, or cloudflared tunnel).",
      },
      { status: 400 }
    );
  }

  const { verifier, challenge, state } = generatePkcePair();
  const clientId = `${origin}/api/oauth/client-metadata.json`;
  const redirectUri = `${origin}/api/oauth/callback`;

  const authUrl = new URL(TANGEM_AUTHORIZE_URL);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("resource", TANGEM_MCP_ENDPOINT);

  const response = NextResponse.redirect(authUrl.toString());
  response.cookies.set(
    TANGEM_PKCE_COOKIE,
    JSON.stringify({ verifier, state, origin }),
    {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      maxAge: 600,
      path: "/",
    }
  );
  return response;
}

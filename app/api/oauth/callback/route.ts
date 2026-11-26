import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { TANGEM_MCP_ENDPOINT, TANGEM_TOKEN_URL } from "@/lib/tangem/client";
import { TANGEM_PKCE_COOKIE, TANGEM_TOKEN_COOKIE } from "@/lib/tangem/oauth";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  if (oauthError) {
    return NextResponse.redirect(
      new URL(`/?oauth_error=${encodeURIComponent(oauthError)}`, url.origin)
    );
  }

  const cookieStore = await cookies();
  const rawPkce = cookieStore.get(TANGEM_PKCE_COOKIE)?.value;
  if (!code || !state || !rawPkce) {
    return NextResponse.redirect(
      new URL("/?oauth_error=missing_state", url.origin)
    );
  }

  let parsed: { verifier: string; state: string; origin: string };
  try {
    parsed = JSON.parse(rawPkce);
  } catch {
    return NextResponse.redirect(
      new URL("/?oauth_error=invalid_pkce", url.origin)
    );
  }

  if (parsed.state !== state) {
    return NextResponse.redirect(
      new URL("/?oauth_error=state_mismatch", url.origin)
    );
  }

  const clientId = `${parsed.origin}/api/oauth/client-metadata.json`;
  const redirectUri = `${parsed.origin}/api/oauth/callback`;

  const tokenRes = await fetch(TANGEM_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: parsed.verifier,
      resource: TANGEM_MCP_ENDPOINT,
    }),
    cache: "no-store",
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => "token_exchange_failed");
    return NextResponse.redirect(
      new URL(
        `/?oauth_error=${encodeURIComponent(errText.slice(0, 120))}`,
        parsed.origin
      )
    );
  }

  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    expires_in?: number;
  };

  if (!tokenData.access_token) {
    return NextResponse.redirect(
      new URL("/?oauth_error=no_access_token", parsed.origin)
    );
  }

  const res = NextResponse.redirect(new URL("/?connected=1", parsed.origin));
  res.cookies.delete(TANGEM_PKCE_COOKIE);
  res.cookies.set(TANGEM_TOKEN_COOKIE, tokenData.access_token, {
    httpOnly: true,
    secure: parsed.origin.startsWith("https://"),
    sameSite: "lax",
    maxAge: tokenData.expires_in ?? 3600,
    path: "/",
  });
  return res;
}

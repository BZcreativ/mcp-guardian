import crypto from "node:crypto";
import { cookies } from "next/headers";

export const TANGEM_TOKEN_COOKIE = "guardian_tangem_access_token";
export const TANGEM_PKCE_COOKIE = "guardian_tangem_pkce";

export function getPublicAppOrigin(request?: Request): string | null {
  const configured =
    process.env.NEXT_PUBLIC_APP_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null);
  if (configured && configured.startsWith("https://")) {
    return configured.replace(/\/+$/, "");
  }
  if (request) {
    const fwdProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const fwdHost =
      request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ??
      request.headers.get("host")?.trim();
    if (fwdProto === "https" && fwdHost) {
      return `https://${fwdHost}`;
    }
    if (request.url.startsWith("https://")) {
      const u = new URL(request.url);
      return `${u.protocol}//${u.host}`;
    }
  }
  return null;
}

export function generatePkcePair() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto
    .createHash("sha256")
    .update(verifier)
    .digest("base64url");
  const state = crypto.randomBytes(16).toString("base64url");
  return { verifier, challenge, state };
}

export async function getServerTangemAccessToken(): Promise<string | null> {
  if (process.env.TANGEM_ACCESS_TOKEN) {
    return process.env.TANGEM_ACCESS_TOKEN;
  }
  const cookieStore = await cookies();
  return cookieStore.get(TANGEM_TOKEN_COOKIE)?.value ?? null;
}

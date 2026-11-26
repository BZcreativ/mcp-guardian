import { NextResponse } from "next/server";
import { TANGEM_PKCE_COOKIE, TANGEM_TOKEN_COOKIE } from "@/lib/tangem/oauth";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(TANGEM_TOKEN_COOKIE);
  res.cookies.delete(TANGEM_PKCE_COOKIE);
  return res;
}

import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { can } from "@media-os/core";
import { buildAuthUrl, pkcePair } from "@media-os/publishing";
import { getSessionContext } from "@/lib/auth";
import { getGoogleOAuth, getTokenCipher } from "@/lib/publishing";

const OAUTH_COOKIE = "yt_oauth";

/** Inicia el OAuth de Google para conectar un canal de YouTube a una marca. */
export async function GET(request: NextRequest) {
  const back = (code: string) => NextResponse.redirect(new URL(`/distribution?yt=${code}`, request.url), { status: 303 });
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.redirect(new URL("/login", request.url));
  if (!can(ctx.role, "social.manage")) return back("forbidden");
  const brand = request.nextUrl.searchParams.get("brand") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(brand)) return back("invalid_brand");
  const cfg = getGoogleOAuth();
  if (!cfg || !getTokenCipher()) return back("not_configured");

  const state = randomBytes(24).toString("base64url");
  const { verifier, challenge } = pkcePair();
  const res = NextResponse.redirect(buildAuthUrl(cfg, state, challenge), { status: 303 });
  res.cookies.set(OAUTH_COOKIE, JSON.stringify({ state, verifier, brand, org: ctx.organization.id }), {
    httpOnly: true,
    secure: request.nextUrl.protocol === "https:",
    sameSite: "lax",
    path: "/api/integrations/youtube",
    maxAge: 600,
  });
  return res;
}

import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { exchangeCode, getMyChannels, YouTubeError } from "@media-os/publishing";
import { getSessionContext } from "@/lib/auth";
import { getGoogleOAuth, getTokenCipher } from "@/lib/publishing";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const OAUTH_COOKIE = "yt_oauth";

function sameString(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Vuelta del OAuth de Google: canjea el código, cifra los tokens y registra el canal. */
export async function GET(request: NextRequest) {
  const done = (code: string) => {
    const res = NextResponse.redirect(new URL(`/distribution?yt=${code}`, request.url), { status: 303 });
    res.cookies.set(OAUTH_COOKIE, "", { path: "/api/integrations/youtube", maxAge: 0 });
    return res;
  };

  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.redirect(new URL("/login", request.url));

  let saved: { state?: string; verifier?: string; brand?: string; org?: string } = {};
  try {
    saved = JSON.parse(request.cookies.get(OAUTH_COOKIE)?.value ?? "{}");
  } catch {
    saved = {};
  }
  const params = request.nextUrl.searchParams;
  if (params.get("error")) return done(params.get("error") === "access_denied" ? "denied" : "google_error");
  const state = params.get("state") ?? "";
  const code = params.get("code") ?? "";
  if (!saved.state || !saved.verifier || !saved.brand || !code || !sameString(state, saved.state)) return done("invalid_state");
  if (saved.org !== ctx.organization.id) return done("invalid_state");

  const cfg = getGoogleOAuth();
  const cipher = getTokenCipher();
  if (!cfg || !cipher) return done("not_configured");

  try {
    const tokens = await exchangeCode(cfg, code, saved.verifier);
    const channels = await getMyChannels(tokens.accessToken);
    const channel = channels[0];
    if (!channel) return done("no_channel");
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc("connect_social_account", {
      p_org: ctx.organization.id,
      p_brand: saved.brand,
      p_platform: "youtube",
      p_external_id: channel.id,
      p_display_name: channel.title,
      p_handle: channel.customUrl,
      p_avatar_url: channel.thumbnailUrl,
      p_scopes: tokens.scopes,
      p_expires_at: tokens.expiresAt.toISOString(),
      p_access_ciphertext: cipher.encrypt(tokens.accessToken),
      p_refresh_ciphertext: tokens.refreshToken ? cipher.encrypt(tokens.refreshToken) : null,
      p_key_version: cipher.currentVersion,
    });
    if (error) return done(error.code === "42501" ? "forbidden" : "save_failed");
    return done(channels.length > 1 ? "connected_first" : "connected");
  } catch (e) {
    return done(e instanceof YouTubeError && e.status === 403 ? "api_disabled" : "google_error");
  }
}

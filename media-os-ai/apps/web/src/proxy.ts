import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicEnv } from "@/lib/env";

const PUBLIC_PATHS = ["/login", "/setup"];

/**
 * Refresca la sesión de Supabase en cada navegación y redirige a /login a
 * quien no ha iniciado sesión. La autorización fina la aplican la capa de
 * acceso a datos (src/lib/auth.ts) y RLS.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const env = getSupabasePublicEnv();

  if (!env) {
    if (pathname === "/setup") return NextResponse.next();
    return NextResponse.redirect(new URL("/setup", request.url));
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
      },
    },
  });

  // getClaims() valida la firma del JWT; no confiar en getSession() en el servidor.
  const { data } = await supabase.auth.getClaims();
  const isAuthenticated = Boolean(data?.claims?.sub);
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (!isAuthenticated && !isPublic && !pathname.startsWith("/auth/")) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  if (isAuthenticated && !pathname.startsWith("/auth/")) {
    // Segundo factor: si el usuario tiene TOTP verificado y la sesión aún es aal1,
    // sólo puede ver /mfa. (Lee la sesión de la cookie ya validada; RLS lo exige igualmente.)
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const needsMfa = aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2";
    if (needsMfa && pathname !== "/mfa") {
      const url = new URL("/mfa", request.url);
      if (pathname !== "/" && pathname !== "/login") url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
    if (!needsMfa && (pathname === "/mfa" || pathname === "/login")) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};

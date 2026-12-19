import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { MEDIA_BUCKET, isUuid } from "@/lib/media";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Descarga autorizada: comprueba la sesión, lee el registro con RLS (sólo miembros de
 * la organización lo ven) y redirige a una URL firmada de 5 minutos.
 *   /library/<id>/download             → original
 *   /library/<id>/download?variant=<v> → versión generada
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/library/[id]/download">) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));
  if (!isUuid(id)) return new NextResponse("No encontrado", { status: 404 });
  const supabase = await createSupabaseServerClient();

  const variantId = request.nextUrl.searchParams.get("variant");
  let path: string | null = null;
  let filename = "archivo";
  if (variantId) {
    if (!isUuid(variantId)) return new NextResponse("No encontrado", { status: 404 });
    const { data } = await supabase
      .from("media_variants")
      .select("storage_path, preset, status, media_assets (original_filename)")
      .eq("id", variantId)
      .eq("asset_id", id)
      .maybeSingle<{ storage_path: string | null; preset: string; status: string; media_assets: { original_filename: string } | null }>();
    if (!data || data.status !== "ready" || !data.storage_path) return new NextResponse("No encontrado", { status: 404 });
    path = data.storage_path;
    const stem = (data.media_assets?.original_filename ?? "video").replace(/\.[^.]+$/, "");
    filename = `${stem}-${data.preset}.${data.storage_path.split(".").pop()}`;
  } else {
    const { data } = await supabase
      .from("media_assets")
      .select("storage_path, original_filename, status")
      .eq("id", id)
      .maybeSingle<{ storage_path: string; original_filename: string; status: string }>();
    if (!data || data.status === "pending_upload") return new NextResponse("No encontrado", { status: 404 });
    path = data.storage_path;
    filename = data.original_filename;
  }

  const { data: signed, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrl(path, 300, { download: filename });
  if (error || !signed) return new NextResponse("No se pudo generar la descarga", { status: 502 });
  return NextResponse.redirect(signed.signedUrl, 303);
}

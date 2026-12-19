import { formatInZone } from "@media-os/core";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { EnrollTotp, RemoveFactor } from "./security-forms";

export async function SecurityCard({ timezone }: { timezone: string }) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.mfa.listFactors();
  const factors = data?.totp ?? [];
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <CardTitle>Verificación en dos pasos</CardTitle>
        {factors.length > 0 ? <Badge tone="success">Activa</Badge> : <Badge tone="warning">Desactivada</Badge>}
      </div>
      <p className="mt-2 text-sm text-muted">
        Con un segundo factor (código TOTP), una contraseña robada no basta para entrar: la base de datos no entrega
        datos de la organización a una sesión sin verificar.
      </p>
      <div className="mt-4">
        {error ? (
          <p className="text-sm text-danger">No se pudieron cargar los factores.</p>
        ) : factors.length > 0 ? (
          <ul className="divide-y divide-border">
            {factors.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                <span>
                  {f.friendly_name ?? "App de autenticación"}
                  <span className="ml-2 text-xs text-muted">desde {formatInZone(f.created_at, timezone)}</span>
                </span>
                <RemoveFactor factorId={f.id} />
              </li>
            ))}
          </ul>
        ) : (
          <EnrollTotp />
        )}
      </div>
    </Card>
  );
}

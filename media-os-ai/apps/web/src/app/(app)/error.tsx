"use client";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Card className="max-w-xl space-y-3 border-danger/40">
      <h1 className="font-semibold">Algo salió mal</h1>
      <p className="text-sm text-muted">{error.message || "Error inesperado."}</p>
      {error.digest ? <p className="text-xs text-muted">Referencia: {error.digest}</p> : null}
      <Button variant="secondary" onClick={reset}>
        Reintentar
      </Button>
    </Card>
  );
}

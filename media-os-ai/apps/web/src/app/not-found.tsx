import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-8 text-center">
      <p className="text-sm text-gold">404</p>
      <h1 className="text-xl font-semibold">Página no encontrada</h1>
      <Link href="/dashboard" className="text-sm text-primary hover:underline">
        Ir al dashboard
      </Link>
    </main>
  );
}

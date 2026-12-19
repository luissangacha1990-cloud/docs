import { describe, expect, it } from "vitest";
import {
  brandProfileSchema,
  brandSetupGaps,
  can,
  canTransition,
  createBrandSchema,
  createOrganizationSchema,
  formatInZone,
  isTerminal,
  parseList,
  PUBLICATION_STATUSES,
  retryDelayMs,
  ROLES,
  shouldAttemptPublish,
  slugify,
  updateBrandSchema,
  zonedLocalToUtc,
} from "../src";

describe("permisos", () => {
  it("el propietario puede todo", () => {
    for (const action of ["brands.create", "members.manage", "publications.approve", "finance.edit"] as const) {
      expect(can("owner", action)).toBe(true);
    }
  });
  it("el editor no aprueba ni gestiona marcas", () => {
    expect(can("editor", "publications.edit")).toBe(true);
    expect(can("editor", "publications.approve")).toBe(false);
    expect(can("editor", "brands.update")).toBe(false);
  });
  it("el analista sólo consulta", () => {
    expect(can("analyst", "analytics.view")).toBe(true);
    expect(can("analyst", "finance.view")).toBe(true);
    expect(can("analyst", "finance.edit")).toBe(false);
    expect(can("analyst", "media.upload")).toBe(false);
  });
  it("sin rol no hay permisos", () => {
    expect(can(null, "analytics.view")).toBe(false);
    expect(ROLES).toHaveLength(5);
  });
});

describe("estados de publicación", () => {
  it("define los 10 estados de la especificación", () => {
    expect(PUBLICATION_STATUSES).toHaveLength(10);
  });
  it("sigue el flujo editorial", () => {
    expect(canTransition("draft", "pending_review")).toBe(true);
    expect(canTransition("pending_review", "approved")).toBe(true);
    expect(canTransition("approved", "scheduled")).toBe(true);
    expect(canTransition("scheduled", "publishing")).toBe(true);
    expect(canTransition("publishing", "published")).toBe(true);
  });
  it("no permite saltarse la aprobación", () => {
    expect(canTransition("draft", "scheduled")).toBe(false);
    expect(canTransition("draft", "published")).toBe(false);
    expect(canTransition("pending_review", "publishing")).toBe(false);
  });
  it("publicado y cancelado son terminales y nunca se republican", () => {
    expect(isTerminal("published")).toBe(true);
    expect(isTerminal("cancelled")).toBe(true);
    expect(canTransition("published", "publishing")).toBe(false);
    expect(shouldAttemptPublish("published")).toBe(false);
    expect(shouldAttemptPublish("failed")).toBe(true);
  });
  it("los reintentos usan espera progresiva con tope", () => {
    expect(retryDelayMs(1)).toBe(60_000);
    expect(retryDelayMs(2)).toBe(120_000);
    expect(retryDelayMs(3)).toBe(240_000);
    expect(retryDelayMs(20)).toBe(3_600_000);
    expect(retryDelayMs(1, { jitter: 1 })).toBe(72_000);
  });
});

describe("marcas", () => {
  it("genera slugs sin acentos", () => {
    expect(slugify("Música Ñandú  Kids!")).toBe("musica-nandu-kids");
    expect(slugify("  --DOSSIER MAGNATE--  ")).toBe("dossier-magnate");
  });
  it("convierte listas eliminando duplicados", () => {
    expect(parseList("negocios, Negocios\nempresas,, ")).toEqual(["negocios", "empresas"]);
  });
  it("valida la creación de marcas", () => {
    expect(createBrandSchema.safeParse({ name: "Nueva", slug: "Nueva Marca" }).success).toBe(false);
    const ok = createBrandSchema.parse({ name: " Nueva ", slug: "nueva-marca" });
    expect(ok).toMatchObject({ name: "Nueva", audience: "general", languages: ["es"], category: null });
  });
  it("normaliza colores y textos vacíos", () => {
    const parsed = updateBrandSchema.parse({
      name: "Tuki",
      category: "",
      description: "  ",
      status: "active",
      audience: "kids",
      languages: ["es", "en"],
      primary_color: "#ff6b6b",
      secondary_color: "",
      accent_color: null,
    });
    expect(parsed.primary_color).toBe("#FF6B6B");
    expect(parsed.secondary_color).toBeNull();
    expect(parsed.category).toBeNull();
    expect(parsed.description).toBeNull();
    expect(updateBrandSchema.safeParse({ ...parsed, primary_color: "rojo" }).success).toBe(false);
    expect(updateBrandSchema.safeParse({ ...parsed, languages: [] }).success).toBe(false);
  });
  it("normaliza hashtags", () => {
    const p = brandProfileSchema.parse({ default_hashtags: "negocios, #Empresas, historia empresarial" });
    expect(p.default_hashtags).toEqual(["#negocios", "#Empresas", "#historiaempresarial"]);
  });
  it("detecta lo que falta para configurar una marca", () => {
    expect(brandSetupGaps({ category: null, primary_color: null }, null)).toHaveLength(4);
    expect(
      brandSetupGaps({ category: "x", primary_color: "#000000" }, { tone_of_voice: "a", target_audience: "b" }),
    ).toEqual([]);
  });
});

describe("organización y fechas", () => {
  it("usa America/Guayaquil por defecto y valida zonas", () => {
    expect(createOrganizationSchema.parse({ name: "Mi grupo", slug: "mi-grupo" }).timezone).toBe("America/Guayaquil");
    expect(createOrganizationSchema.safeParse({ name: "Mi grupo", slug: "mi-grupo", timezone: "Nada/Nada" }).success).toBe(false);
  });
  it("convierte hora local de Guayaquil (UTC-5) a UTC", () => {
    expect(zonedLocalToUtc("2026-12-24T19:30", "America/Guayaquil").toISOString()).toBe("2026-12-25T00:30:00.000Z");
  });
  it("respeta los cambios de horario (DST)", () => {
    // Nueva York: UTC-4 en julio, UTC-5 en enero
    expect(zonedLocalToUtc("2026-07-01T09:00", "America/New_York").toISOString()).toBe("2026-07-01T13:00:00.000Z");
    expect(zonedLocalToUtc("2026-01-15T09:00", "America/New_York").toISOString()).toBe("2026-01-15T14:00:00.000Z");
  });
  it("formatea en la zona de la organización", () => {
    const s = formatInZone("2026-12-25T00:30:00Z", "America/Guayaquil", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    expect(s).toBe("19:30");
  });
});

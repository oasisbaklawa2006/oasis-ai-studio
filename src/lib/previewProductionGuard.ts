/** Build-time guard: a Vercel Preview must never be compiled against the Production project. */
/** The project's default host and its custom domain both reach Production. */
const PRODUCTION_MARKERS = ["tcxvcatsqqertcnycuop", "api.oasisbaklawa.com"];

export function assertPreviewNotProduction(
  vercelEnv: string | undefined,
  supabaseUrl: unknown,
): void {
  if (vercelEnv !== "preview") return;
  const url = String(supabaseUrl ?? "").toLowerCase();
  if (PRODUCTION_MARKERS.some((marker) => url.includes(marker))) {
    throw new Error("Preview build blocked: VITE_SUPABASE_URL points at Production.");
  }
}

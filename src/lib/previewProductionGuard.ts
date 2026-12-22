/** Build-time guard: a Vercel Preview must never be compiled against the Production project. */
const PRODUCTION_PROJECT_REF = "tcxvcatsqqertcnycuop";

export function assertPreviewNotProduction(
  vercelEnv: string | undefined,
  supabaseUrl: unknown,
): void {
  if (vercelEnv !== "preview") return;
  if (
    String(supabaseUrl ?? "")
      .toLowerCase()
      .includes(PRODUCTION_PROJECT_REF)
  ) {
    throw new Error("Preview build blocked: VITE_SUPABASE_URL points at Production.");
  }
}

import { useEffect, useState } from "react";
import { canWriteProductsDirectly, isCatalogueContributor } from "@/shared/auth/centralPermissions";

const MODE_TEXT = {
  direct: "Your changes are saved straight away.",
  draft: "Your changes go to the owner for approval first.",
  readonly: "You can look, but not change anything here.",
};

export function CatalogueWriteModeBanner() {
  const [mode, setMode] = useState<keyof typeof MODE_TEXT | null>(null);
  useEffect(() => {
    (async () => {
      if (await canWriteProductsDirectly()) return setMode("direct");
      if (await isCatalogueContributor()) return setMode("draft");
      setMode("readonly");
    })();
  }, []);
  return (
    <p className="mb-4 rounded-md border bg-muted/30 px-3 py-2 text-sm">
      {mode === null ? "Checking your access…" : MODE_TEXT[mode]}
    </p>
  );
}

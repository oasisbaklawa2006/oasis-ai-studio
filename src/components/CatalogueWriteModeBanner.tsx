import { useEffect, useState } from "react";
import { canWriteProductsDirectly, isCatalogueContributor } from "@/shared/auth/centralPermissions";

const MODE_TEXT = {
  direct: "Your changes need no approval. On a product form, press Save to keep them.",
  draft: "Your changes go to the owner for approval first.",
  readonly: "You can look, but not change anything here.",
};

export function CatalogueWriteModeBanner() {
  const [text, setText] = useState("Checking your access…");
  useEffect(() => {
    (async () => {
      if (await canWriteProductsDirectly()) setText(MODE_TEXT.direct);
      else if (await isCatalogueContributor()) setText(MODE_TEXT.draft);
      else setText(MODE_TEXT.readonly);
    })();
  }, []);
  return <p className="mb-4 rounded-md border bg-muted/30 px-3 py-2 text-sm">{text}</p>;
}

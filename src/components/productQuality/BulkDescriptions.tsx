import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { AI_DRAFT_SPACING_MS, draftDescription } from "@/features/productQuality/descriptionAssist";
import type { ProductQualityQueueRow } from "@/features/productQuality/productQualityQueue";
import { changeDescription } from "@/features/productQuality/qualityEdits";

type Draft = { row: ProductQualityQueueRow; text: string; problem: string; saved: boolean };

/** Writes descriptions for the selected products. Nothing is saved until a person saves it. */
export function BulkDescriptions({
  rows,
  onSaved,
}: Readonly<{ rows: ProductQualityQueueRow[]; onSaved: () => Promise<void> }>) {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);
  const stopped = useRef(false);
  // Leaving the screen stops the run, so no further calls are made or charged.
  useEffect(
    () => () => {
      stopped.current = true;
    },
    [],
  );
  const todo = rows.filter((r) => r.issues.includes("missing_description"));
  const ready = drafts.filter((d) => !d.saved && d.text.trim());

  // Read through a call: Stop changes the flag while the loop is waiting.
  const isStopped = () => stopped.current;

  const update = (id: string, patch: Partial<Draft>) => {
    setDrafts((all) => all.map((d) => (d.row.productId === id ? { ...d, ...patch } : d)));
  };

  const write = async () => {
    stopped.current = false;
    setBusy(true);
    setDrafts([]);
    for (const [index, row] of todo.entries()) {
      if (index > 0) await new Promise((done) => setTimeout(done, AI_DRAFT_SPACING_MS));
      if (isStopped()) break;
      setProgress(`Writing ${index + 1} of ${todo.length}…`);
      const result = await draftDescription(row);
      setDrafts((all) => [
        ...all,
        {
          row,
          text: result.ok ? result.description : "",
          problem: result.ok ? "" : result.reason,
          saved: false,
        },
      ]);
    }
    setProgress("");
    setBusy(false);
  };

  const save = async (draft: Draft) => {
    const id = draft.row.productId;
    const reason = await changeDescription(id, draft.row.stored, "description", draft.text);
    update(id, { problem: reason ?? "", saved: !reason });
    return !reason;
  };

  const saveMany = async (list: Draft[]) => {
    setBusy(true);
    let saved = 0;
    for (const draft of list) if (await save(draft)) saved += 1;
    if (saved > 0) await onSaved();
    setBusy(false);
  };

  return (
    <section className="luxe-panel mb-4 space-y-3" aria-label="AI descriptions">
      <h2 className="text-sm font-medium">Write descriptions with AI</h2>
      <p className="text-xs text-muted-foreground">
        Select products, read each draft, then save. About 13 seconds a product; keep this page
        open.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={busy || todo.length === 0} onClick={() => void write()}>
          Draft descriptions for selected ({todo.length})
        </Button>
        {progress ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              stopped.current = true;
            }}
          >
            Stop
          </Button>
        ) : null}
        {ready.length > 0 ? (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void saveMany(ready)}
          >
            Save all shown ({ready.length})
          </Button>
        ) : null}
        <output className="text-xs text-muted-foreground">{progress}</output>
      </div>
      <ul className="space-y-3">
        {drafts.map((d) => (
          <li key={d.row.productId} className="space-y-1">
            <p className="text-sm font-medium">
              {d.row.productName}
              {d.saved ? " (saved)" : ""}
            </p>
            {d.text && !d.saved ? (
              <>
                <Textarea
                  aria-label={`Description for ${d.row.productName}`}
                  value={d.text}
                  onChange={(e) => {
                    update(d.row.productId, { text: e.target.value });
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy || !d.text.trim()}
                  onClick={() => void saveMany([d])}
                >
                  Save
                </Button>
              </>
            ) : null}
            {d.problem ? (
              <p role="alert" className="text-xs text-destructive">
                {d.problem}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

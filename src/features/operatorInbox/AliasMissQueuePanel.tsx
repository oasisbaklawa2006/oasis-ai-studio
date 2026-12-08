import { useState } from "react";
import { Button } from "@/components/ui/button";
import { submitCatalogueDraft } from "@/features/catalogueDrafts/draftService";
import type { RuntimeAlternative } from "@/features/productIntelligence/runtime/types";
import {
  type AliasMissEntry,
  buildAliasMissQueue,
  buildAliasProposalPayload,
} from "./aliasMissQueue";
import type { InboundWhatsAppMessage } from "./types";

type Status = { tone: "ready" | "error"; text: string };

export function AliasMissQueuePanel({ messages }: { messages: readonly InboundWhatsAppMessage[] }) {
  const entries = buildAliasMissQueue(messages);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<Map<string, Status>>(() => new Map());

  const propose = async (entry: AliasMissEntry, candidate: RuntimeAlternative) => {
    setBusy(entry.key);
    const result = await submitCatalogueDraft({
      draftType: "alias",
      operation: "create",
      payload: buildAliasProposalPayload(entry, candidate),
      targetRecordId: null,
    });
    setBusy(null);
    setStatus((prev) =>
      new Map(prev).set(
        entry.key,
        result.ok
          ? { tone: "ready", text: `Proposed for review → ${candidate.sku}` }
          : { tone: "error", text: result.message },
      ),
    );
  };

  return (
    <section aria-label="Alias misses" data-testid="alias-miss-queue" className="card-elevated p-4">
      <p className="type-eyebrow text-muted-foreground">Closed loop · WhatsApp</p>
      <h2 className="type-section mt-1">Unresolved product names</h2>
      <p className="type-caption mt-1 text-muted-foreground">
        Proposals go to the catalogue review queue as drafts. They never create a live alias, and
        nothing here changes an order. Genie (order-parse) misses are not shown: Core owns that data
        and no Studio read contract exists yet.
      </p>
      {entries.length === 0 ? (
        <p className="type-meta mt-3">No unresolved names in the stored inbox resolutions.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {entries.map((entry) => (
            <li key={entry.key} className="rounded-lg border p-3">
              <p className="type-control">“{entry.utterance}”</p>
              <p className="type-caption text-muted-foreground">
                {entry.customer_label} · {entry.reason}
              </p>
              {entry.candidates.length === 0 ? (
                <p className="type-meta mt-2">No candidate SKU. Search the catalogue manually.</p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {entry.candidates.map((c) => (
                    <Button
                      key={c.sku}
                      size="sm"
                      variant="outline"
                      disabled={busy === entry.key}
                      onClick={() => void propose(entry, c)}
                    >
                      Link to {c.sku} · {c.product_name}{" "}
                      <span className="tabular-nums">({Math.round(c.confidence * 100)}%)</span>
                    </Button>
                  ))}
                </div>
              )}
              {status.get(entry.key) !== undefined && (
                <p
                  role="status"
                  aria-live="polite"
                  className={`type-meta mt-2 inline-block rounded px-2 py-1 ${
                    status.get(entry.key)?.tone === "ready" ? "status-ready" : "status-error"
                  }`}
                >
                  {status.get(entry.key)?.text}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

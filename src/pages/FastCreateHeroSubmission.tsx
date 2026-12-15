import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import {
  type FastCreatePhotoReceipt,
  fetchFastCreatePhotoReceipts,
  uploadFastCreateHero,
} from "@/features/fastCreate/uploadFastCreateHero";

function PhotoSubmission({ actor, draftId }: { actor: string; draftId?: string }) {
  const [receipts, setReceipts] = useState<FastCreatePhotoReceipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const active = useRef(false);
  const generation = useRef(0);
  const submitLock = useRef(false);

  const load = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setLoadError(null);
    setReceipts([]);
    setFile(null);
    try {
      const rows = await fetchFastCreatePhotoReceipts(actor, draftId);
      if (active.current && request === generation.current) setReceipts(rows);
    } catch (error) {
      if (active.current && request === generation.current) {
        setLoadError(error instanceof Error ? error.message : "Could not load product drafts.");
      }
    } finally {
      if (active.current && request === generation.current) setLoading(false);
    }
  }, [actor, draftId]);

  useEffect(() => {
    active.current = true;
    void load();
    return () => {
      active.current = false;
      generation.current += 1;
    };
  }, [load]);

  const receipt = draftId ? receipts.find((row) => row.id === draftId) : undefined;
  const submit = async () => {
    if (submitLock.current || !file || !receipt?.productId || submitted) return;
    submitLock.current = true;
    setSubmitting(true);
    setSubmissionError(null);
    try {
      await uploadFastCreateHero(file, actor, receipt.id, receipt.productId);
      if (!active.current) return;
      setSubmitted(true);
      setFile(null);
    } catch (error) {
      if (!active.current) return;
      setSubmissionError(
        error instanceof Error ? error.message : "Could not confirm photo submission.",
      );
    } finally {
      submitLock.current = false;
      if (active.current) setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader
        title="Fast Create — private photo submission"
        subtitle="Step 2: submit a hero photo against an approved product, for separate media review."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to="/products/new/fast">Fast Create</Link>
            </Button>
            <Button variant="outline" onClick={load} disabled={loading || submitting}>
              Refresh status
            </Button>
          </div>
        }
      />
      {loading ? (
        <p role="status" aria-live="polite">
          Loading product approval status…
        </p>
      ) : loadError ? (
        <p role="alert" className="text-destructive">
          {loadError}
        </p>
      ) : draftId && !receipt ? (
        <p role="status">No accessible Fast Create product draft matches this reference.</p>
      ) : !draftId ? (
        <section className="card-elevated space-y-3 p-4">
          <h2 className="font-medium">Your submitted product drafts</h2>
          <p className="text-sm text-muted-foreground">
            Select a draft to check its status or submit its photo after approval.
          </p>
          {receipts.length === 0 && <p>No Fast Create product drafts found.</p>}
          {receipts.map((row) => (
            <div
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-2 border-b p-2"
            >
              <div className="min-w-0 break-words">
                <p className="font-medium">{row.productName}</p>
                <p className="text-xs text-muted-foreground">{row.status.replaceAll("_", " ")}</p>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to={`/products/new/fast/media?draft=${encodeURIComponent(row.id)}`}>
                  Open draft
                </Link>
              </Button>
            </div>
          ))}
        </section>
      ) : receipt ? (
        <section className="card-elevated space-y-4 p-4">
          <h2 className="font-medium break-words">{receipt.productName}</h2>
          <p role="status">Product draft status: {receipt.status.replaceAll("_", " ")}</p>
          {!receipt.productId ? (
            <p className="text-sm text-muted-foreground">
              The product must be approved with an assigned product record before a photo can be
              submitted. Refresh after the reviewer has approved the product.
            </p>
          ) : submitted ? (
            <p role="status" className="text-success">
              Photo submitted for review. It is not published or assigned as the live hero yet.
            </p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                This file will be uploaded to private staging. Only an authorized reviewer can
                approve and promote it.
              </p>
              <label className="block text-sm font-medium" htmlFor="fast-create-private-photo">
                Select hero photo
              </label>
              <input
                id="fast-create-private-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                className="block w-full text-sm"
                disabled={submitting}
                onChange={(event) => {
                  setFile(event.currentTarget.files?.[0] ?? null);
                  setSubmissionError(null);
                }}
              />
              <Button type="button" onClick={submit} disabled={!file || submitting}>
                {submitting ? "Submitting privately…" : "Submit photo for review"}
              </Button>
              {submissionError && (
                <p role="alert" className="text-sm text-destructive">
                  {submissionError}
                </p>
              )}
            </>
          )}
          <Button asChild variant="outline">
            <Link to="/products/new/fast/media">All my submitted drafts</Link>
          </Button>
        </section>
      ) : null}
    </div>
  );
}

export default function FastCreateHeroSubmission() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const draftId = params.get("draft") ?? undefined;
  if (!user) return <p role="status">Sign in to continue photo submission.</p>;
  return <PhotoSubmission key={`${user.id}:${draftId ?? ""}`} actor={user.id} draftId={draftId} />;
}

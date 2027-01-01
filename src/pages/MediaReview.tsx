import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { MediaPreviewImage } from "@/components/MediaPreviewImage";
import { PageHeader } from "@/components/PageHeader";
import { PrivateMediaPreview } from "@/components/PrivateMediaPreview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  isMediaCatalogueApprovalAvailable,
  isMediaDraftApprovalUiBlocked,
  MEDIA_CATALOGUE_APPROVAL_BLOCKED_MESSAGE,
} from "@/features/mediaWorkspace/mediaCatalogueApprovalPolicy";
import {
  formatSubmissionAge,
  formatSubmitterDisplay,
  mediaSubmissionProductLabel,
  mediaSubmissionStatusLabel,
  safeDisplayableMediaUrl,
  shouldShowMediaReviewEmptyState,
  summarizeMediaSubmissionPayload,
} from "@/features/mediaWorkspace/mediaLibraryDisplay";
import { isStagedPromotionCandidate } from "@/features/mediaWorkspace/mediaPromotion";
import {
  approveMediaSubmission,
  fetchMediaSubmissions,
  fetchSubmissionProductNames,
  type MediaSubmissionRow,
  type MediaSubmissionStatus,
  rejectMediaSubmission,
} from "@/features/mediaWorkspace/mediaReviewDesk";
import { AI_CLEAN_UP_SOURCE } from "@/features/photoCleanUp/photoCleanUpClient";
import { plainError } from "@/lib/plainError";

const TABS: { key: MediaSubmissionStatus; label: string }[] = [
  { key: "pending_approval", label: "Awaiting approval" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
];

/** Reviewer desk for catalogue media submissions. Access is enforced entirely by the
 * router-level `CatalogueReviewerGate` wrapping this route in App.tsx — this component
 * assumes access is already granted and only loads/displays data (#228). */
function CleanedPhotoOriginal({
  original,
  onShow,
}: {
  original?: MediaSubmissionRow;
  onShow: (original: MediaSubmissionRow) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="font-medium">Cleaned up with AI. Compare it with its original.</div>
      {!original ? (
        <div className="text-destructive">
          Its original submission was not found. Do not approve without it.
        </div>
      ) : original.status === "pending_approval" && isStagedPromotionCandidate(original.payload) ? (
        <PrivateMediaPreview draftId={original.id} payload={original.payload} />
      ) : (
        <div>
          Original: {mediaSubmissionStatusLabel(original.status)},{" "}
          {formatSubmissionAge(original.submitted_at)}{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              onShow(original);
            }}
          >
            Show the original
          </button>
        </div>
      )}
    </div>
  );
}

const MediaReview = () => {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<MediaSubmissionRow[]>([]);
  const [activeTab, setActiveTab] = useState<MediaSubmissionStatus>("pending_approval");
  const [reasons, setReasons] = useState<Map<string, string>>(() => new Map());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [inFlight, setInFlight] = useState<Set<string>>(() => new Set());
  const [productNames, setProductNames] = useState<ReadonlyMap<string, string>>(() => new Map());
  const actionLocks = useRef(new Set<string>());
  const loadSequence = useRef(0);
  const mounted = useRef(true);
  const mediaApprovalAvailable = isMediaCatalogueApprovalAvailable();

  const load = async () => {
    const sequence = ++loadSequence.current;
    setLoading(true);
    setItems([]);
    try {
      const rows = await fetchMediaSubmissions(["pending_approval", "approved", "rejected"]);
      if (sequence !== loadSequence.current) return;
      setItems(rows);
      setLoadError(null);
      const names = await fetchSubmissionProductNames(rows);
      if (sequence === loadSequence.current) setProductNames(names);
    } catch (e) {
      if (sequence !== loadSequence.current) return;
      setItems([]);
      const message = `Submissions could not be loaded. ${plainError(e)}`;
      setLoadError(message);
      toast.error(message);
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: run once on mount only; load() identity is stable in intent
  useEffect(() => {
    // Reviewer access is enforced by the router-level CatalogueReviewerGate (see App.tsx)
    // so this page-level effect only loads data — it never re-checks or re-derives
    // access itself, keeping one shared resolver as the sole authority (#228).
    void load();
    return () => {
      loadSequence.current += 1;
      mounted.current = false;
    };
  }, []);

  const groupedByStatus = useMemo(
    () => ({
      pending_approval: items.filter((i) => i.status === "pending_approval"),
      approved: items.filter((i) => i.status === "approved"),
      rejected: items.filter((i) => i.status === "rejected"),
    }),
    [items],
  );

  // A new object on every request, so asking for the same submission again scrolls again.
  const [shown, setShown] = useState<{ id: string } | null>(null);
  const showSubmission = (submission: MediaSubmissionRow) => {
    setActiveTab(submission.status as MediaSubmissionStatus);
    setShown({ id: submission.id });
  };
  useEffect(() => {
    if (shown) document.getElementById(`media-submission-${shown.id}`)?.scrollIntoView();
  }, [shown]);

  const currentItems = useMemo(() => {
    switch (activeTab) {
      case "pending_approval":
        return groupedByStatus.pending_approval;
      case "approved":
        return groupedByStatus.approved;
      case "rejected":
        return groupedByStatus.rejected;
    }
  }, [activeTab, groupedByStatus]);

  const rejectionReasonFor = (submissionId: string): string => reasons.get(submissionId) ?? "";

  const approve = async (row: MediaSubmissionRow) => {
    if (isMediaDraftApprovalUiBlocked("media", row.payload)) {
      toast.warning(MEDIA_CATALOGUE_APPROVAL_BLOCKED_MESSAGE);
      return;
    }
    if (
      loading ||
      loadError ||
      row.status !== "pending_approval" ||
      actionLocks.current.has(row.id)
    )
      return;
    actionLocks.current.add(row.id);
    setInFlight((prev) => new Set(prev).add(row.id));
    try {
      const res = await approveMediaSubmission(row.id, row.payload);
      if (!mounted.current) return;
      if (!res.ok) {
        toast.error(res.message);
        await load();
        return;
      }
      toast.success("Media approved");
      await load();
    } finally {
      actionLocks.current.delete(row.id);
      if (mounted.current) {
        setInFlight((prev) => {
          const next = new Set(prev);
          next.delete(row.id);
          return next;
        });
      }
    }
  };

  const reject = async (row: MediaSubmissionRow) => {
    if (
      loading ||
      loadError ||
      row.status !== "pending_approval" ||
      actionLocks.current.has(row.id)
    )
      return;
    actionLocks.current.add(row.id);
    setInFlight((prev) => new Set(prev).add(row.id));
    try {
      const reason = rejectionReasonFor(row.id);
      const res = await rejectMediaSubmission(row.id, reason);
      if (!mounted.current) return;
      if (!res.ok) {
        toast.error(res.message);
        await load();
        return;
      }
      toast.success("Media rejected");
      setReasons((prev) => {
        const next = new Map(prev);
        next.set(row.id, "");
        return next;
      });
      await load();
    } finally {
      actionLocks.current.delete(row.id);
      if (mounted.current) {
        setInFlight((prev) => {
          const next = new Set(prev);
          next.delete(row.id);
          return next;
        });
      }
    }
  };

  return (
    <>
      <PageHeader
        title="Media Review"
        subtitle="Approve or reject the photos your team sent. Approved photos go onto the product."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link to="/media">Media Library</Link>
          </Button>
        }
      />

      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {TABS.map((tab) => {
            const count = groupedByStatus[tab.key].length;
            const isActive = activeTab === tab.key;
            return (
              <Button
                key={tab.key}
                variant={isActive ? "default" : "outline"}
                className="rounded-full"
                onClick={() => {
                  setActiveTab(tab.key);
                }}
              >
                {tab.label} ({count})
              </Button>
            );
          })}
        </div>

        {loading && (
          <div className="text-sm text-muted-foreground py-8 text-center">Loading submissions…</div>
        )}

        {!loading && loadError && (
          <div className="rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
            Failed to load media submissions: {loadError}
            <Button variant="outline" onClick={() => void load()} className="ml-3">
              Retry
            </Button>
          </div>
        )}

        {!loading &&
          shouldShowMediaReviewEmptyState({
            loading,
            loadError,
            itemCount: currentItems.length,
          }) && (
            <div className="catalogue-empty py-10">
              <p className="catalogue-empty-text">No media submissions in this section.</p>
            </div>
          )}

        {!loading &&
          !loadError &&
          currentItems.map((row) => {
            const summary = summarizeMediaSubmissionPayload(row.payload);
            const isPending = row.status === "pending_approval";
            const isRejected = row.status === "rejected";
            const previewUrl = safeDisplayableMediaUrl(summary.fileUrl);

            return (
              <div key={row.id} id={`media-submission-${row.id}`} className="luxe-panel space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="text-sm space-y-1">
                    <div className="font-semibold text-foreground">{summary.typeLabel}</div>
                    <div className="text-muted-foreground">
                      Product:{" "}
                      {productNames.get(summary.productId ?? "") ??
                        mediaSubmissionProductLabel(summary.productId)}
                    </div>
                    <div className="text-muted-foreground">
                      {formatSubmissionAge(row.submitted_at)}
                    </div>
                    {(row.submitter_name || row.submitter_email) && (
                      <div className="text-muted-foreground">
                        Submitted by: {formatSubmitterDisplay(row)}
                      </div>
                    )}
                  </div>
                  <span className="badge-soft catalogue-status-review">
                    {mediaSubmissionStatusLabel(row.status)}
                  </span>
                </div>

                <div className="grid sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-4">
                  {previewUrl ? (
                    <div className="aspect-square max-w-[200px] rounded-lg border bg-muted overflow-hidden">
                      {previewUrl.includes(".mp4") || previewUrl.includes(".webm") ? (
                        <a
                          href={previewUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-center h-full min-h-[120px] text-xs text-muted-foreground p-4 text-center underline-offset-4 hover:underline"
                        >
                          Open video preview
                        </a>
                      ) : (
                        <MediaPreviewImage
                          url={previewUrl}
                          alt={summary.altText !== "—" ? summary.altText : "Media preview"}
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                  ) : isPending && isStagedPromotionCandidate(row.payload) ? (
                    <PrivateMediaPreview draftId={row.id} payload={row.payload} />
                  ) : (
                    <div className="text-xs text-muted-foreground rounded-lg border border-dashed p-4">
                      No preview for this one.
                    </div>
                  )}

                  <div className="text-sm space-y-1">
                    {row.payload?.source === AI_CLEAN_UP_SOURCE && (
                      <CleanedPhotoOriginal
                        original={items.find((i) => i.id === row.payload?.original_draft_id)}
                        onShow={showSubmission}
                      />
                    )}
                    {summary.angle !== "—" && (
                      <div>
                        <span className="font-medium">Angle:</span> {summary.angle}
                      </div>
                    )}
                    <div>
                      <span className="font-medium">File:</span> {summary.altText}
                    </div>
                    {isRejected && (
                      <div className="text-destructive font-medium pt-1">
                        Reason: {row.rejection_reason || row.review_notes || "No reason provided"}
                      </div>
                    )}
                  </div>
                </div>

                {isPending && (
                  <div className="flex flex-col gap-2 pt-1">
                    {(!mediaApprovalAvailable ||
                      isMediaDraftApprovalUiBlocked("media", row.payload)) && (
                      <div className="rounded-md border border-dashed bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                        {MEDIA_CATALOGUE_APPROVAL_BLOCKED_MESSAGE}
                      </div>
                    )}
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Input
                        className="flex-1"
                        placeholder="Rejection reason (required)"
                        value={rejectionReasonFor(row.id)}
                        onChange={(e) => {
                          const value = e.target.value;
                          setReasons((prev) => {
                            const next = new Map(prev);
                            next.set(row.id, value);
                            return next;
                          });
                        }}
                        aria-label="Rejection reason"
                      />
                      <div className="flex gap-2 shrink-0">
                        <Button
                          variant="outline"
                          className="rounded-full"
                          onClick={() => reject(row)}
                          disabled={!rejectionReasonFor(row.id).trim() || inFlight.has(row.id)}
                        >
                          Reject
                        </Button>
                        {mediaApprovalAvailable &&
                          !isMediaDraftApprovalUiBlocked("media", row.payload) && (
                            <Button
                              className="rounded-full"
                              onClick={() => approve(row)}
                              disabled={inFlight.has(row.id)}
                            >
                              Approve
                            </Button>
                          )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
      </div>
    </>
  );
};

export default MediaReview;

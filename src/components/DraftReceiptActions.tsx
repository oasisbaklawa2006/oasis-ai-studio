import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useCatalogueReviewer } from "@/hooks/useCatalogueReviewer";

/** Where to go after submitting a draft: the inbox only opens for reviewers. */
export function DraftReceiptActions() {
  const nav = useNavigate();
  const { isReviewer } = useCatalogueReviewer();
  return (
    <div className="flex flex-wrap items-center gap-3">
      {isReviewer ? (
        <Button
          onClick={() => {
            void nav("/approvals");
          }}
        >
          Approval Inbox
        </Button>
      ) : (
        <span className="text-sm text-muted-foreground">A reviewer will check it.</span>
      )}
      <Button
        variant="outline"
        onClick={() => {
          void nav("/products");
        }}
      >
        Back to products
      </Button>
    </div>
  );
}

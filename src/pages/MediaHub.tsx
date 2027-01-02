import { useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { useMediaLibraryAvailable } from "@/features/mediaLibrary/library";
import { PhotoLibrary } from "@/features/mediaLibrary/PhotoLibrary";
import Media from "./Media";

/**
 * The photo library beside the photos already on products. Until the database has the library
 * (Core `studio_media_library_v1`), or for someone it refuses, the page stays as it was.
 */
const MediaHub = () => {
  const [params, setParams] = useSearchParams();
  const hasLibrary = useMediaLibraryAvailable();

  if (hasLibrary === null) {
    return (
      <p role="status" className="py-12 text-center text-sm text-muted-foreground">
        Loading media…
      </p>
    );
  }
  if (!hasLibrary) return <Media />;

  const onProducts = params.get("view") === "products";
  return (
    <>
      <nav aria-label="Media views" className="mb-4 flex gap-2">
        <Button
          size="sm"
          variant={onProducts ? "outline" : "default"}
          aria-current={onProducts ? undefined : "page"}
          onClick={() => {
            setParams({});
          }}
        >
          Photo library
        </Button>
        <Button
          size="sm"
          variant={onProducts ? "default" : "outline"}
          aria-current={onProducts ? "page" : undefined}
          onClick={() => {
            setParams({ view: "products" });
          }}
        >
          On products
        </Button>
      </nav>
      {onProducts ? (
        <Media />
      ) : (
        <>
          <PageHeader
            title="Media Library"
            subtitle="Add photos first. Attach them to products when you are ready."
          />
          <PhotoLibrary />
        </>
      )}
    </>
  );
};

export default MediaHub;

import { Filter, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type ProductSearchControlsProps = {
  query: string;
  onQuery: (value: string) => void;
  filtersOpen: boolean;
  activeFilters: number;
  onToggleFilters: () => void;
};

/** Search box and filter toggle. Both are named, and the box keeps a focus outline. */
export function ProductSearchControls({
  query,
  onQuery,
  filtersOpen,
  activeFilters,
  onToggleFilters,
}: ProductSearchControlsProps) {
  return (
    <>
      <Search className="h-4 w-4 text-accent shrink-0" aria-hidden="true" />
      <Input
        aria-label="Search products"
        value={query}
        onChange={(e) => {
          onQuery(e.target.value);
        }}
        placeholder="Search by name, SKU, alias…"
        className="border-0 focus-visible:ring-2 px-2 bg-transparent text-sm min-w-0 flex-1"
      />
      <Button
        variant="outline"
        size="sm"
        aria-label={activeFilters > 0 ? `Filters, ${String(activeFilters)} active` : "Filters"}
        aria-expanded={filtersOpen}
        onClick={onToggleFilters}
        className="shrink-0 rounded-full"
      >
        <Filter className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
        <span className="hidden sm:inline">Filters</span>
        {activeFilters > 0 ? ` · ${String(activeFilters)}` : ""}
      </Button>
    </>
  );
}

import { Alert, AlertDescription } from "@/components/ui/alert";
import type { HamperBillingPreview } from "./hamperBilling";

/** Level 2 hamper BOM billing preview: GST groups, MRP total, single-line warning, unknown-rate guard. */
export function HamperBillingPreviewCard({ preview }: { preview: HamperBillingPreview }) {
  return (
    <div className="space-y-2 rounded-md border p-3" data-testid="hamper-billing-preview">
      <p className="text-sm font-medium">
        {preview.mode === "itemized_by_gst" ? "Itemized by GST rate" : "Combined single line"} · MRP
        total ₹{preview.mrp_total.toFixed(2)}
      </p>
      <ul className="text-sm">
        {preview.groups.map((g) => (
          <li key={`${g.gst_rate ?? "unknown"}|${g.hsn_code ?? ""}`}>
            {g.gst_rate === null ? "Unknown GST" : `${g.gst_rate}% GST`}
            {g.hsn_code ? ` · HSN ${g.hsn_code}` : ""} · {g.component_count} item(s) · ₹
            {g.mrp_total.toFixed(2)}
          </li>
        ))}
      </ul>
      {preview.warnings.includes("COMBINED_SINGLE_LINE_APPLIES_HIGHEST_GST") && (
        <Alert variant="destructive">
          <AlertDescription>
            Single-line billing applies the highest GST rate to every item in this hamper.
          </AlertDescription>
        </Alert>
      )}
      {preview.warnings.includes("INCOMPLETE_COMPONENT_GST_RATE") && (
        <Alert variant="destructive">
          <AlertDescription>
            At least one component has no GST rate. Set the rate on the component or the BOM row
            before billing this hamper.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

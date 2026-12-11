import { CheckCircle2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { bumpComplianceManualEditGeneration } from "@/features/compliance/complianceAiStaleGuard";
import {
  approveComplianceFieldInMap,
  complianceFieldDisplayLabel,
  manualComplianceFieldMetaPatch,
  readComplianceFieldMeta,
  readComplianceFormField,
} from "@/features/compliance/complianceFieldLiterals";
import {
  type ComplianceFieldMetaMap,
  canApproveComplianceFields,
} from "@/shared/ai/complianceApproval";
import {
  AI_COMPLIANCE_UI_DISCLAIMER,
  type ComplianceSensitiveField,
} from "@/shared/ai/complianceConstants";
import {
  PERSISTED_COMPLIANCE_PRODUCT_COLUMNS,
  UI_ONLY_COMPLIANCE_FIELDS,
} from "@/shared/ai/compliancePersistence";

type Props = {
  form: Record<string, unknown>;
  set: (key: string, value: unknown) => void;
  roles: string[];
  metaMap: ComplianceFieldMetaMap;
  setMetaMap: React.Dispatch<React.SetStateAction<ComplianceFieldMetaMap>>;
  onManualEdit: (field: ComplianceSensitiveField) => void;
};

export function ComplianceAiPanel({
  form,
  roles,
  metaMap,
  setMetaMap,
}: Props) {
  const canApprove = canApproveComplianceFields(roles);

  const approveField = (field: ComplianceSensitiveField) => {
    if (!canApprove) {
      toast.error("Only owner, admin, or product manager can approve compliance fields.");
      return;
    }
    bumpComplianceManualEditGeneration();
    setMetaMap((prev) => approveComplianceFieldInMap(prev, field, roles[0] ?? "admin"));
    toast.success(`${complianceFieldDisplayLabel(field)} approved for save.`);
  };

  const pendingFields = Object.entries(metaMap).filter(
    ([, meta]) => meta?.source === "ai_suggestion" && !meta.approved,
  );

  const authorityFields = [
    ...PERSISTED_COMPLIANCE_PRODUCT_COLUMNS,
    ...UI_ONLY_COMPLIANCE_FIELDS,
  ] as const;

  const authorityStatus = (field: ComplianceSensitiveField) => {
    const value = readComplianceFormField(form, field);
    const hasValue = value !== null && value !== undefined && String(value).trim() !== "";
    const meta = readComplianceFieldMeta(metaMap, field);
    if (!hasValue) return { label: "Missing", className: "text-destructive" };
    if (meta?.source === "ai_suggestion" && !meta.approved) {
      return { label: "AI pending approval", className: "text-warning" };
    }
    if (meta?.approved) return { label: "Approved for save", className: "text-success" };
    if (
      PERSISTED_COMPLIANCE_PRODUCT_COLUMNS.includes(
        field as (typeof PERSISTED_COMPLIANCE_PRODUCT_COLUMNS)[number],
      )
    ) {
      return { label: "Saved on product", className: "text-success" };
    }
    return { label: "Draft (form only)", className: "text-muted-foreground" };
  };

  return (
    <div className="space-y-4">
      <Alert variant="default" className="border-warning/40 bg-warning/10">
        <ShieldAlert className="h-4 w-4" />
        <AlertTitle>Compliance safety</AlertTitle>
        <AlertDescription>{AI_COMPLIANCE_UI_DISCLAIMER}</AlertDescription>
      </Alert>

      <div className="rounded-md border p-3 space-y-2">
        <p className="text-sm font-medium">Authority status (persisted fields)</p>
        <ul className="text-xs space-y-1">
          {authorityFields.map((field) => {
            const status = authorityStatus(field);
            return (
              <li key={field} className="flex items-center justify-between gap-2">
                <span>{complianceFieldDisplayLabel(field as ComplianceSensitiveField)}</span>
                <span className={status.className}>{status.label}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <Alert variant="default">
        <AlertTitle>Manual entry required</AlertTitle>
        <AlertDescription>
          The AI compliance provider is retired, so GST, HSN, allergens, nutrition and shelf-life are
          not suggested or filled automatically. Enter each value from the recipe sheet, lab report or
          other verified evidence; an authorized approver then approves it for save.
        </AlertDescription>
      </Alert>

      {pendingFields.length > 0 && (
        <div className="rounded-md border p-3 space-y-2">
          <p className="text-sm font-medium">
            Pending AI suggestions (require approval before save)
          </p>
          <ul className="space-y-1">
            {pendingFields.map(([field]) => (
              <li key={field} className="flex items-center justify-between gap-2 text-sm">
                <span>{complianceFieldDisplayLabel(field as ComplianceSensitiveField)}</span>
                {canApprove ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => approveField(field as ComplianceSensitiveField)}
                  >
                    <CheckCircle2 className="h-3 w-3 mr-1" />
                    Approve for save
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">Awaiting approver</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        Manual edits to compliance fields are tracked separately. Contributors may suggest; only
        authorized roles may approve GST/HSN and related compliance fields.
      </p>
    </div>
  );
}

export function trackManualComplianceEdit(
  field: ComplianceSensitiveField,
  setMetaMap: React.Dispatch<React.SetStateAction<ComplianceFieldMetaMap>>,
  onManualEdit: (field: ComplianceSensitiveField) => void,
) {
  bumpComplianceManualEditGeneration();
  onManualEdit(field);
  setMetaMap((prev) => manualComplianceFieldMetaPatch(prev, field));
}

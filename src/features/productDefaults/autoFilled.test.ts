import { describe, expect, it } from "vitest";
import { AUTO_FILLED_REVIEW_LABEL, describeAutoFilledDefaults } from "./autoFilled";

describe("describeAutoFilledDefaults", () => {
  it("lists tax, UOM and storage presets for a classified line", () => {
    const fields = describeAutoFilledDefaults("baklawa");
    const byField = Object.fromEntries(fields.map((f) => [f.field, f.value]));
    expect(byField.gst_rate).toBe("18");
    expect(byField.hsn_code).toBe("19059090");
    expect(byField.primary_uom).toBe("kg");
    expect(byField.production_department).toBe("arabic_sweets");
  });

  it("never presents presets for an unclassified or empty selection", () => {
    expect(describeAutoFilledDefaults("other")).toEqual([]);
    expect(describeAutoFilledDefaults("")).toEqual([]);
    expect(describeAutoFilledDefaults(null)).toEqual([]);
  });

  it("uses the required review wording", () => {
    expect(AUTO_FILLED_REVIEW_LABEL).toBe("Auto-filled — review");
  });
});

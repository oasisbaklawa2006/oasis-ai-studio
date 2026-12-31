// Company details filled into new product drafts. The record of truth is
// Core's app_settings row "company_identity"; keep these in step with it.
export const COMPANY_IDENTITY = {
  legalName: "TCF Chocolates & Gifts Pvt. Ltd.",
  address: "10/62, Kirti Nagar Industrial Area, New Delhi - 110015, INDIA",
  email: "info@oasisbaklawa.com",
  carePhone: "+91-9999792959",
  fssai: "13320007000438",
} as const;

export const LABEL_MANUFACTURER_DETAILS = `Manufactured By: Oasis Baklawa - ${COMPANY_IDENTITY.legalName}, ${COMPANY_IDENTITY.address}`;

/** Fill the maker and FSSAI licence on a draft only where the product has none; a reviewer still approves them. */
export function withCompanyLabelDefaults(
  compliance: Record<string, unknown>,
): Record<string, unknown> {
  return {
    ...compliance,
    fssai_licence_number: compliance.fssai_licence_number || COMPANY_IDENTITY.fssai,
    label_manufacturer_details: compliance.label_manufacturer_details || LABEL_MANUFACTURER_DETAILS,
  };
}

export const isEmailMarketingDesignation = (designation) =>
  String(designation || "").trim().toLowerCase() ===
  "email marketing executive";


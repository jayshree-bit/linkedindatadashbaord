export const isCallVerifiedMissing = (value) => {
  const normalized = String(value ?? "").trim().toLowerCase();
  return !normalized || normalized === "na" || normalized === "-";
};

export const normalizeAbmName = (value) => String(value ?? "").trim().toLowerCase();

export const normalizeAbmDomain = (value) => {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw) return "";
  try {
    return new URL(raw.includes("://") ? raw : `https://${raw}`)
      .hostname.replace(/^www\./, "");
  } catch {
    return raw.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
  }
};

const duplicateKey = (identity, disposition) => {
  const normalizedIdentity = String(identity || "").trim().toLowerCase();
  const normalizedDisposition = normalizeAbmName(disposition);
  return normalizedIdentity && normalizedDisposition
    ? `${normalizedIdentity}\u0000${normalizedDisposition}`
    : "";
};

export const checkAbmDuplicates = (rows, existing) => {
  const existingNames = new Set(
    existing
      .map((row) =>
        duplicateKey(
          row.companyNameKey || normalizeAbmName(row.companyName),
          row.disposition,
        ),
      )
      .filter(Boolean),
  );
  const existingDomains = new Set(
    existing
      .map((row) =>
        duplicateKey(
          row.domainKey || normalizeAbmDomain(row.domain),
          row.disposition,
        ),
      )
      .filter(Boolean),
  );
  const seenNames = new Set();
  const seenDomains = new Set();

  return rows.map(({ record, rowNumber }) => {
    const nameKey = duplicateKey(
      record.companyNameKey || normalizeAbmName(record.companyName),
      record.disposition,
    );
    const domainKey = duplicateKey(
      record.domainKey || normalizeAbmDomain(record.domain),
      record.disposition,
    );
    const reasons = [];

    if (nameKey && existingNames.has(nameKey)) {
      reasons.push("Company name already exists with this disposition");
    }
    if (domainKey && existingDomains.has(domainKey)) {
      reasons.push("Domain already exists with this disposition");
    }
    if (nameKey && seenNames.has(nameKey)) {
      reasons.push("Company name repeats with this disposition in this file");
    }
    if (domainKey && seenDomains.has(domainKey)) {
      reasons.push("Domain repeats with this disposition in this file");
    }

    if (nameKey) seenNames.add(nameKey);
    if (domainKey) seenDomains.add(domainKey);
    return {
      rowNumber,
      record,
      duplicate: reasons.length > 0,
      reason: reasons.join("; "),
    };
  });
};

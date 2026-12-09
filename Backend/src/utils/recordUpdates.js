import { normalizeAbmDomain, normalizeAbmName } from "./abmDuplicates.js";

const monthKeyInIst = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.map(({ type, value: partValue }) => [type, partValue]),
  );
  return `${values.year}-${values.month}`;
};

export const isCurrentIstMonth = (createdAt, now = new Date()) => {
  const createdMonth = monthKeyInIst(createdAt);
  return Boolean(createdMonth && createdMonth === monthKeyInIst(now));
};

export const getIstCalendarMonthRange = (year, month) => {
  const offsetMs = 330 * 60 * 1000;
  return {
    start: new Date(Date.UTC(year, month - 1, 1) - offsetMs),
    end: new Date(Date.UTC(year, month, 1) - offsetMs),
  };
};

export const getUtcCalendarMonthRange = (year, month) => ({
  start: new Date(Date.UTC(year, month - 1, 1)),
  end: new Date(Date.UTC(year, month, 1)),
});

export const isRecordOwnedBy = (record, user) => {
  const userId = String(user?._id || user?.id || "");
  const ownerId = String(record?.uploadedBy || "");
  if (ownerId) return Boolean(userId && ownerId === userId);

  const userNames = new Set(
    [user?.name, user?.fullName, user?.employeeName, user?.username, user?.email]
      .map((name) => String(name || "").trim().toLowerCase())
      .filter(Boolean),
  );
  return userNames.has(String(record?.uploadedByName || "").trim().toLowerCase());
};

export const getChangedFieldNames = (current, patch) =>
  Object.entries(patch).flatMap(([field, nextValue]) => {
    const currentValue = current?.[field];
    const same =
      currentValue instanceof Date || nextValue instanceof Date
        ? new Date(currentValue).getTime() === new Date(nextValue).getTime()
        : String(currentValue ?? "") === String(nextValue ?? "");
    return same ? [] : [field];
  });

export const resolveUniqueMatch = (records) => {
  const unique = new Map(
    records.map((record) => [String(record._id), record]),
  );
  if (unique.size > 1) return { record: null, ambiguous: true };
  return { record: unique.values().next().value || null, ambiguous: false };
};

export const matchCdqaRecords = (record, candidates) => {
  const email = String(record.emailAddress || "").trim().toLowerCase();
  const linkedin = String(record.linkedinProfileLink || "")
    .trim()
    .toLowerCase()
    .replace(/\/+$/, "");
  return candidates.filter(
    (candidate) =>
      (email &&
        String(candidate.emailAddress || "").trim().toLowerCase() === email) ||
      (linkedin &&
        String(candidate.linkedinProfileLink || "")
          .trim()
          .toLowerCase()
          .replace(/\/+$/, "") === linkedin),
  );
};

export const matchAbmRecords = (record, candidates) => {
  const name = normalizeAbmName(record.companyNameKey || record.companyName);
  const domain = normalizeAbmDomain(record.domainKey || record.domain);
  const disposition = normalizeAbmName(record.disposition);
  return candidates.filter((candidate) => {
    if (normalizeAbmName(candidate.disposition) !== disposition) return false;
    const sameName =
      name &&
      normalizeAbmName(candidate.companyNameKey || candidate.companyName) === name;
    const sameDomain =
      domain &&
      normalizeAbmDomain(candidate.domainKey || candidate.domain) === domain;
    return Boolean(sameName || sameDomain);
  });
};

export const IST_OFFSET_MINUTES = 330;
export const SHIFT_START_MINUTES = 18 * 60 + 30;
export const SHIFT_END_MINUTES = 3 * 60 + 30;

export const getIstParts = (date) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
};

export const getShiftDate = (timestamp) => {
  const parts = getIstParts(new Date(timestamp));
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);

  if (minutes > SHIFT_END_MINUTES && minutes < SHIFT_START_MINUTES) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (minutes <= SHIFT_END_MINUTES) date.setUTCDate(date.getUTCDate() - 1);
  const dateMonth = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dateDay = String(date.getUTCDate()).padStart(2, "0");
  return `${date.getUTCFullYear()}-${dateMonth}-${dateDay}`;
};

export const stampShiftUploadRecord = (
  record,
  uploadedAt,
  shiftDate = getShiftDate(uploadedAt),
) => ({
  ...record,
  ...(shiftDate ? { date: new Date(`${shiftDate}T00:00:00.000Z`) } : {}),
  createdAt: uploadedAt,
  updatedAt: uploadedAt,
});

export const getMonthLifecycle = (year, month, currentYear, currentMonth) => {
  const selected = year * 12 + month;
  const current = currentYear * 12 + currentMonth;
  if (selected < current) return "completed";
  if (selected > current) return "future";
  return "current";
};

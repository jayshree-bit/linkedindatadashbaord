export const getAttendanceStatus = (date, counts, currentShift) => {
  const day = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  if (day === 0 || day === 6) return "Off";
  if (date > currentShift.date || (date === currentShift.date && !currentShift.active)) {
    return "Upcoming";
  }
  return Number(counts?.cdqa || 0) + Number(counts?.cd || 0) + Number(counts?.abm || 0) > 0
    ? "Present"
    : "Absent";
};

export const getAttendanceBonus = (absentDays) =>
  Number.isInteger(absentDays) && absentDays >= 0 && absentDays <= 2 ? 1 : 0;

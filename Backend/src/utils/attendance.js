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
  Number.isFinite(Number(absentDays)) &&
  Number(absentDays) >= 0 &&
  Number(absentDays) <= 2
    ? 1
    : 0;

export const attendanceStatusFromCode = (value) => {
  const code = String(value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
  if (!code) return "Not Recorded";

  const statuses = {
    P: "Present",
    A: "Absent",
    W: "Week Off",
    H: "Holiday",
    HD: "Half Day",
    "L (VL)": "Leave",
    "L (BL)": "Leave",
  };
  const status = statuses[code];
  if (!status) {
    throw new Error(`Unsupported attendance code "${String(value).trim()}".`);
  }
  return status;
};

export const getAttendanceDayUnits = (status) => {
  if (status === "Present") return { present: 1, absent: 0 };
  if (status === "Absent") return { present: 0, absent: 1 };
  if (status === "Half Day") return { present: 0.5, absent: 0.5 };
  return { present: 0, absent: 0 };
};

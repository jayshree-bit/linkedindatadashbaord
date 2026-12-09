const normalizeEmployeeCode = (value) => String(value || "").trim().toUpperCase();
const idOf = (value) => String(value?._id ?? value ?? "");

export const buildQualityConsoleStatusSummary = (
  users,
  cdqaRows,
  cdRows,
) => {
  const rowsByUserId = new Map();
  const usersByCode = new Map();

  const summaries = users.map((user) => {
    const summary = {
      employeeId: idOf(user._id),
      employeeName: user.name || user.username || user.email || "Unknown",
      employeeCode: user.employeeCode || "",
      designation: user.designation || "",
      profilePhoto: user.profilePhoto || null,
      cdqaTotal: 0,
      cdqaQualified: 0,
      cdqaDisqualified: 0,
      cdTotal: 0,
      cdQualified: 0,
      cdDisqualified: 0,
      qualified: 0,
      disqualified: 0,
    };
    rowsByUserId.set(summary.employeeId, summary);

    const code = normalizeEmployeeCode(user.employeeCode);
    if (code) {
      const usersWithCode = usersByCode.get(code) || [];
      usersWithCode.push(summary);
      usersByCode.set(code, usersWithCode);
    }

    return summary;
  });

  const applyCounts = (aggregateRows, prefix) => {
    for (const aggregateRow of aggregateRows) {
      const employeeCode = normalizeEmployeeCode(
        aggregateRow._id?.employeeCode,
      );
      const matchingUsers = usersByCode.get(employeeCode) || [];
      const summary =
        matchingUsers.length === 1
          ? matchingUsers[0]
          : rowsByUserId.get(idOf(aggregateRow._id?.uploadedBy));
      if (!summary) continue;

      const qualified = Number(aggregateRow.qualified) || 0;
      const disqualified = Number(aggregateRow.disqualified) || 0;
      summary[`${prefix}Total`] += Number(aggregateRow.total) || 0;
      summary[`${prefix}Qualified`] += qualified;
      summary[`${prefix}Disqualified`] += disqualified;
      summary.qualified += qualified;
      summary.disqualified += disqualified;
    }
  };

  applyCounts(cdqaRows, "cdqa");
  applyCounts(cdRows, "cd");

  for (const summary of summaries) {
    summary.cdDisqualifiedConverted = Math.round(
      summary.cdDisqualified / 2.5,
    );
    summary.disqualified =
      summary.cdqaDisqualified + summary.cdDisqualifiedConverted;
    const combinedTotal =
      summary.cdqaTotal + summary.cdDisqualifiedConverted;
    summary.overallQualityPercentage = combinedTotal
      ? Number(
          (
            ((summary.cdqaTotal - summary.cdqaDisqualified) /
              combinedTotal) *
            100
          ).toFixed(2),
        )
      : null;
  }

  return summaries.sort((left, right) =>
    left.employeeName.localeCompare(right.employeeName),
  );
};

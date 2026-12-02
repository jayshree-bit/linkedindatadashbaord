const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

export const calculateTenure = (dateOfJoining, referenceDate = new Date()) => {
  if (!dateOfJoining) return { years: null, months: null };

  const joiningDate = new Date(dateOfJoining);
  const currentDate = new Date(referenceDate);
  if (
    Number.isNaN(joiningDate.getTime()) ||
    Number.isNaN(currentDate.getTime()) ||
    joiningDate > currentDate
  ) {
    return { years: null, months: null };
  }

  let years = currentDate.getUTCFullYear() - joiningDate.getUTCFullYear();
  let months = currentDate.getUTCMonth() - joiningDate.getUTCMonth();
  if (currentDate.getUTCDate() < joiningDate.getUTCDate()) months -= 1;
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years, months };
};

export const calculateMonthlyScore = ({
  cdqaCount = 0,
  monthlyTarget = 0,
  qualityPoints = 0,
  attendancePoints = 0,
  managerPoints = 0,
}) => {
  const count = Number(cdqaCount) || 0;
  const target = Number(monthlyTarget) || 0;
  const quality = Number(qualityPoints) || 0;
  const attendance = Number(attendancePoints) || 0;
  const manager = Number(managerPoints) || 0;
  const productivityPoints = target > 0 ? round((count / target) * 49) : 0;

  return {
    productivityPercentage: target > 0 ? round((count / target) * 100) : null,
    productivityPoints,
    totalScore: round(productivityPoints + quality + attendance + manager),
  };
};

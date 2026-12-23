const round = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const IST_OFFSET_MS = 330 * MINUTE_MS;
const DEFAULT_SHIFT = { shiftStartTime: "18:30", shiftEndTime: "03:30" };

export const calculateCompletedTenureMonths = (dateOfJoining, asOfDate) => {
  const joinedAt = new Date(dateOfJoining);
  const evaluatedAt = new Date(asOfDate);
  if (!Number.isFinite(joinedAt.getTime()) || !Number.isFinite(evaluatedAt.getTime())) {
    throw new RangeError("Joining and evaluation dates must be valid.");
  }
  if (evaluatedAt < joinedAt) return 0;

  const monthDifference =
    (evaluatedAt.getUTCFullYear() - joinedAt.getUTCFullYear()) * 12 +
    evaluatedAt.getUTCMonth() -
    joinedAt.getUTCMonth();
  if (monthDifference <= 0) return 0;

  const joinedMonthIndex = joinedAt.getUTCMonth() + monthDifference;
  const anniversaryYear =
    joinedAt.getUTCFullYear() + Math.floor(joinedMonthIndex / 12);
  const anniversaryMonth = joinedMonthIndex % 12;
  const lastDayOfAnniversaryMonth = new Date(
    Date.UTC(anniversaryYear, anniversaryMonth + 1, 0),
  ).getUTCDate();
  const anniversaryDay = Math.min(
    joinedAt.getUTCDate(),
    lastDayOfAnniversaryMonth,
  );
  const anniversary = Date.UTC(
    anniversaryYear,
    anniversaryMonth,
    anniversaryDay,
    joinedAt.getUTCHours(),
    joinedAt.getUTCMinutes(),
    joinedAt.getUTCSeconds(),
    joinedAt.getUTCMilliseconds(),
  );

  return Math.max(
    0,
    monthDifference - (evaluatedAt.getTime() < anniversary ? 1 : 0),
  );
};

export const calculateSeniorReviewedLeadCount = (assignments) =>
  assignments.reduce((total, assignment) => {
    if (!assignment.seniorReviewedAt) return total;
    const assignedLeadCount =
      assignment.assignedLeadCount ??
      assignment.fileId?.leadCount ??
      assignment.auditedLeadCount ??
      0;
    const leadCount = Number(assignedLeadCount);
    return total + (Number.isFinite(leadCount) ? Math.max(0, leadCount) : 0);
  }, 0);

const getShiftWindow = ({
  shiftStartTime = DEFAULT_SHIFT.shiftStartTime,
  shiftEndTime = DEFAULT_SHIFT.shiftEndTime,
} = {}) => {
  const parseMinutes = (value) => {
    if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
      throw new RangeError("Quality shift times must use HH:mm format.");
    }
    const [hours, minutes] = value.split(":").map(Number);
    return hours * 60 + minutes;
  };
  const startMinutes = parseMinutes(shiftStartTime);
  const endMinutes = parseMinutes(shiftEndTime);
  if (startMinutes === endMinutes) {
    throw new RangeError("Quality shift start and end times must be different.");
  }
  const durationMinutes =
    endMinutes > startMinutes
      ? endMinutes - startMinutes
      : 24 * 60 - startMinutes + endMinutes;
  return {
    startMs: startMinutes * MINUTE_MS,
    durationMs: durationMinutes * MINUTE_MS,
  };
};

const toShiftClock = (value) => {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) {
    throw new RangeError("Quality TAT timestamp must be a valid date.");
  }
  return timestamp + IST_OFFSET_MS;
};

const fromShiftClock = (value) => new Date(value - IST_OFFSET_MS);

const firstShiftStartAtOrAfter = (shiftClockTime, shiftStartMs, shiftDurationMs) => {
  let shiftStart =
    Math.floor((shiftClockTime - shiftStartMs) / DAY_MS) * DAY_MS +
    shiftStartMs;
  if (shiftStart + shiftDurationMs <= shiftClockTime) {
    shiftStart += DAY_MS;
  }
  return shiftStart;
};

export const addQualityShiftHours = (startAt, hours, shiftConfig) => {
  const durationMs = Number(hours) * 60 * MINUTE_MS;
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    throw new RangeError("Quality TAT hours must be a non-negative number.");
  }
  const shift = getShiftWindow(shiftConfig);

  let cursor = toShiftClock(startAt);
  let remainingMs = durationMs;
  while (remainingMs > 0) {
    let shiftStart = firstShiftStartAtOrAfter(cursor, shift.startMs, shift.durationMs);
    if (shiftStart > cursor) cursor = shiftStart;

    const availableMs = shiftStart + shift.durationMs - cursor;
    const workedMs = Math.min(remainingMs, availableMs);
    cursor += workedMs;
    remainingMs -= workedMs;
  }

  return fromShiftClock(cursor);
};

export const calculateQualityShiftMinutes = (startAt, endAt, shiftConfig) => {
  const start = toShiftClock(startAt);
  const end = toShiftClock(endAt);
  if (end < start) {
    throw new RangeError("Quality TAT end time cannot be before its start time.");
  }
  const shift = getShiftWindow(shiftConfig);

  let shiftStart = firstShiftStartAtOrAfter(start, shift.startMs, shift.durationMs);
  if (shiftStart > start) {
    shiftStart -= DAY_MS;
  }

  let totalMs = 0;
  for (; shiftStart < end; shiftStart += DAY_MS) {
    const overlapStart = Math.max(start, shiftStart);
    const overlapEnd = Math.min(end, shiftStart + shift.durationMs);
    totalMs += Math.max(0, overlapEnd - overlapStart);
  }
  return Math.floor(totalMs / MINUTE_MS);
};

export const findQualityTATRule = (rules, campaignType, leadCount, campaignKind) => {
  const matchingRules = rules.filter(
    (rule) =>
      rule.campaignType === campaignType &&
      leadCount >= rule.minLeads &&
      (rule.maxLeads == null || leadCount <= rule.maxLeads),
  );
  return (
    matchingRules.find((rule) => rule.campaignKind === campaignKind) ||
    matchingRules.find((rule) => !rule.campaignKind)
  );
};

export const isManagerRpfCurrent = (qaCommentUpload, rpfUpload) =>
  Boolean(
    qaCommentUpload &&
      rpfUpload?.fileType === "manager-rpf" &&
      new Date(rpfUpload.uploadedAt).getTime() >
        new Date(qaCommentUpload.uploadedAt).getTime(),
  );

export const isRectificationCampaignNameMatch = (inputName, campaignName) => {
  const normalize = (value) =>
    String(value || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
  const input = normalize(inputName);
  const candidate = normalize(campaignName);
  if (!input || !candidate || Math.min(input.length, candidate.length) < 8) {
    return false;
  }
  return input === candidate || candidate.includes(input) || input.includes(candidate);
};

export const calculateAssignmentDownloadDelayMinutes = ({
  assignedAt,
  downloadedAt,
  shiftStartTime,
  shiftEndTime,
}) => {
  if (!downloadedAt) return null;

  return calculateQualityShiftMinutes(assignedAt, downloadedAt, {
    shiftStartTime,
    shiftEndTime,
  });
};

export const calculateAssignmentAuditUploadDelayMinutes = ({
  dueAt,
  auditFileUploads,
}) => {
  const latestUpload = auditFileUploads?.[auditFileUploads.length - 1];
  if (!latestUpload?.uploadedAt || !dueAt) return null;
  const lateMs = new Date(latestUpload.uploadedAt).getTime() - new Date(dueAt).getTime();
  return lateMs > 0 ? Math.ceil(lateMs / MINUTE_MS) : 0;
};

export const isAssignmentAuditUploadOnTime = ({ dueAt, auditFileUploads }) => {
  const latestUpload = auditFileUploads?.[auditFileUploads.length - 1];
  if (!latestUpload?.uploadedAt || !dueAt) return null;
  return new Date(latestUpload.uploadedAt).getTime() <= new Date(dueAt).getTime();
};

export const calculateRAFeedbackKpi = ({ assignedResourceCount, entries, config }) => {
  const requiredPerResource = Number(config.requiredPerResource);
  const maxPoints = Number(config.maxPoints);
  const requiredFeedbacks = Math.max(0, Number(assignedResourceCount) || 0) * requiredPerResource;
  const completedSlots = new Set(
    entries
      .filter((entry) => entry.resourceId && entry.cycle)
      .map((entry) => `${entry.resourceId}:${entry.cycle}`),
  );
  const feedbackGiven = Math.min(completedSlots.size, requiredFeedbacks);
  const missedFeedbacks = Math.max(0, requiredFeedbacks - feedbackGiven);
  const tiers = [...config.missedFeedbackTiers].sort((left, right) => {
    if (left.maxMissed == null) return 1;
    if (right.maxMissed == null) return -1;
    return left.maxMissed - right.maxMissed;
  });
  const missedTier = tiers.find(
    (tier) => tier.maxMissed == null || missedFeedbacks <= tier.maxMissed,
  );
  const pointsBeforeIncorrectPenalty = Number(missedTier?.points) || 0;
  const incorrectFeedbackCount = entries.filter(
    (entry) => entry.reviewStatus === "incorrect",
  ).length;
  const points = round(
    Math.min(
      maxPoints,
      Math.max(
        0,
        pointsBeforeIncorrectPenalty -
          incorrectFeedbackCount * Number(config.incorrectPenalty),
      ),
    ),
  );

  return {
    assignedResources: Math.max(0, Number(assignedResourceCount) || 0),
    requiredFeedbacks,
    feedbackGiven,
    missedFeedbacks,
    incorrectFeedbackCount,
    maxPoints,
    points,
  };
};

export const calculateDeliveryPercentage = (assignments) => {
  const onTimeAssignments = assignments.filter(
    (assignment) =>
      assignment.status === "approved" &&
      assignment.submittedAt &&
      new Date(assignment.submittedAt).getTime() <= new Date(assignment.dueAt).getTime(),
  );
  return {
    eligibleFiles: assignments.length,
    onTimeFiles: onTimeAssignments.length,
    percentage: assignments.length
      ? (onTimeAssignments.length / assignments.length) * 100
      : 0,
  };
};

export const calculateQualityComponentPoints = ({
  config,
  deliveryPercentage,
  accuracyPercentage,
  totalErrors,
  escalationCount,
  minorEscalationCount = 0,
  majorEscalationCount = 0,
  completedTaskCount,
  maxTeamTaskCount,
  auditedLeadCount,
  attendancePercentage,
  feedbackKpi,
  managerPoints = 0,
  learningPercentage = 100,
  teamSatisfactionPercentage = 0,
  engagementActivitiesPercentage = 0,
  reportingQualityChecklist = {},
}) => {
  const isQualityAnalyst = config.designation === "Quality Analyst";
  const isSeniorQualityAnalyst =
    config.designation === "Senior Quality Analyst";
  const usesEscalationScore = isQualityAnalyst || isSeniorQualityAnalyst;
  const qualityAnalystAccuracyTiers = [100, 92, 80, 65, 45, 20, 0];
  const accuracyErrorTier = Math.min(Math.max(Math.floor(totalErrors), 0), 6);
  const tiers = [...config.accuracyTiers]
    .sort((left, right) => left.errors - right.errors)
    .filter((tier) => tier.errors <= totalErrors);
  const scoredAccuracyPercentage =
    isQualityAnalyst
      ? qualityAnalystAccuracyTiers[accuracyErrorTier]
      : config.accuracyMethod === "error-tier"
        ? tiers[tiers.length - 1]?.percentage ?? 0
        : accuracyPercentage;
  const escalationDeduction =
    Math.max(0, minorEscalationCount) * 5 +
    Math.max(0, majorEscalationCount) * 10;
  const adhocPercentage = maxTeamTaskCount
    ? (completedTaskCount / maxTeamTaskCount) * 100
    : 0;
  const auditPercentage = config.monthlyAuditTarget
    ? Math.min((auditedLeadCount / config.monthlyAuditTarget) * 100, 100)
    : 0;
  if (config.kpiDeliveryPoints == null) {
    const legacyComponents = {
      delivery: round((deliveryPercentage / 100) * config.deliveryPoints),
      accuracy: round((scoredAccuracyPercentage / 100) * config.accuracyPoints),
      escalation: round(Math.max(0, config.escalationPoints - 3 * escalationCount)),
      adHocTasks: round((adhocPercentage / 100) * config.adHocPoints),
      fileAuditing: round((auditPercentage / 100) * config.auditPoints),
      attendance: attendancePercentage >= 90 ? config.attendancePoints : 0,
    };
    return {
      scoredAccuracyPercentage: round(scoredAccuracyPercentage),
      adhocPercentage: round(adhocPercentage),
      auditPercentage: round(auditPercentage),
      components: legacyComponents,
      incentiveComponents: {},
      kpiPoints: round(
        Object.values(legacyComponents).reduce((total, points) => total + points, 0),
      ),
      incentivePoints: 0,
      managerPoints: 0,
    };
  }
  const isSenior = config.designation === "Senior Quality Analyst";
  const errorRate = auditedLeadCount
    ? (totalErrors / auditedLeadCount) * 100
    : null;
  const errorRatePoints =
    errorRate === null
      ? 0
      : errorRate === 0
        ? config.kpiErrorRatePoints
        : errorRate <= 2
          ? config.kpiErrorRatePoints / 2
          : errorRate <= 4
            ? config.kpiErrorRatePoints / 4
            : 0;
  const normalizedTeamSatisfaction = Math.min(
    Math.max(Number(teamSatisfactionPercentage) || 0, 0),
    100,
  );
  const normalizedEngagementActivities = Math.min(
    Math.max(Number(engagementActivitiesPercentage) || 0, 0),
    100,
  );
  const teamMoralePercentage =
    (normalizedTeamSatisfaction + normalizedEngagementActivities) / 2;
  const feedbackPercentage = feedbackKpi?.maxPoints
    ? (Number(feedbackKpi.points || 0) / Number(feedbackKpi.maxPoints)) * 100
    : 0;
  const reportingQualityCriteria = [
    "clarityOfComments",
    "properRca",
    "completenessOfFields",
    "correctErrorCategorization",
  ];
  const completedReportingQualityCriteria = reportingQualityCriteria.filter(
    (criterion) => reportingQualityChecklist?.[criterion] === true,
  ).length;
  const reportingQualityPercentage =
    (completedReportingQualityCriteria / reportingQualityCriteria.length) * 100;
  const learningPointRatios = new Map([
    [100, 1],
    [80, 0.8],
    [50, 0.6],
    [25, 0.5],
    [0, 0],
  ]);
  const normalizedLearningPercentage = Math.min(
    Math.max(Number(learningPercentage) || 0, 0),
    100,
  );
  const learningPointRatio =
    learningPointRatios.get(normalizedLearningPercentage) ??
    normalizedLearningPercentage / 100;
  const learningPoints = round(learningPointRatio * config.kpiLearningPoints);
  const components = isSenior
    ? {
        delivery: round((deliveryPercentage / 100) * config.kpiDeliveryPoints),
        accuracy: round((scoredAccuracyPercentage / 100) * config.kpiAccuracyPoints),
        clientEscalation: round(
          Math.max(
            0,
            Number(config.kpiEscalationPoints || 0) - escalationDeduction,
          ),
        ),
        adHocTasks: round((adhocPercentage / 100) * config.kpiAdHocPoints),
        errorRate: round(errorRatePoints),
        teamMorale: round(
          (teamMoralePercentage / 100) * config.kpiTeamMoralePoints,
        ),
        learning: learningPoints,
        attendance: attendancePercentage >= 90 ? config.kpiAttendancePoints : 0,
        ...(config.kpiManagerPoints == null
          ? {}
          : { manager: round(Math.min(managerPoints, config.kpiManagerPoints)) }),
      }
    : {
        delivery: round((deliveryPercentage / 100) * config.kpiDeliveryPoints),
        accuracy: round((scoredAccuracyPercentage / 100) * config.kpiAccuracyPoints),
        ...(isQualityAnalyst
          ? {
              clientEscalation: round(
                Math.max(0, Number(config.kpiEscalationPoints || 0) - escalationDeduction),
              ),
            }
          : {}),
        adHocTasks: round((adhocPercentage / 100) * config.kpiAdHocPoints),
        qualityOperationalImpact: round(
          (reportingQualityPercentage / 100) *
            config.kpiQualityOperationalImpactPoints,
        ),
        raFeedback: round((feedbackPercentage / 100) * config.kpiRaFeedbackPoints),
        learning: learningPoints,
        attendance: attendancePercentage >= 90 ? config.kpiAttendancePoints : 0,
        ...(config.kpiManagerPoints == null
          ? {}
          : { manager: round(Math.min(managerPoints, config.kpiManagerPoints)) }),
      };
  const incentiveComponents = {
    delivery: round((deliveryPercentage / 100) * config.incentiveDeliveryPoints),
    accuracy: round((scoredAccuracyPercentage / 100) * config.incentiveAccuracyPoints),
    ...(usesEscalationScore
      ? {
          clientEscalation: round(
            Math.max(0, Number(config.incentiveEscalationPoints || 0) - escalationDeduction),
          ),
        }
      : {}),
    adHocTasks: round((adhocPercentage / 100) * config.incentiveAdHocPoints),
    fileAuditing: round((auditPercentage / 100) * config.incentiveAuditPoints),
    attendance: attendancePercentage >= 90 ? config.incentiveAttendancePoints : 0,
  };
  return {
    scoredAccuracyPercentage: round(scoredAccuracyPercentage),
    adhocPercentage: round(adhocPercentage),
    auditPercentage: round(auditPercentage),
    reportingQualityPercentage: round(reportingQualityPercentage),
    reportingQualityChecklist,
    completedReportingQualityCriteria,
    totalReportingQualityCriteria: reportingQualityCriteria.length,
    learningPercentage: normalizedLearningPercentage,
    learningPoints,
    errorRatePercentage: errorRate === null ? null : round(errorRate),
    teamMoralePercentage: round(teamMoralePercentage),
    teamSatisfactionPercentage: round(normalizedTeamSatisfaction),
    engagementActivitiesPercentage: round(normalizedEngagementActivities),
    components,
    incentiveComponents,
    kpiPoints: round(Object.values(components).reduce((total, points) => total + points, 0)),
    incentivePoints: round(
      Object.values(incentiveComponents).reduce((total, points) => total + points, 0),
    ),
    managerPoints: round(Math.min(managerPoints, config.kpiManagerPoints)),
  };
};

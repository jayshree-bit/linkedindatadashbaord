const round = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const IST_OFFSET_MS = 330 * MINUTE_MS;
const DEFAULT_SHIFT = { shiftStartTime: "18:30", shiftEndTime: "03:30" };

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

export const findQualityTATRule = (rules, campaignType, leadCount) =>
  rules.find(
    (rule) =>
      rule.campaignType === campaignType &&
      leadCount >= rule.minLeads &&
      (rule.maxLeads == null || leadCount <= rule.maxLeads),
  );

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
  completedTaskCount,
  maxTeamTaskCount,
  auditedLeadCount,
  attendancePercentage,
}) => {
  const tiers = [...config.accuracyTiers]
    .sort((left, right) => left.errors - right.errors)
    .filter((tier) => tier.errors <= totalErrors);
  const scoredAccuracyPercentage =
    config.accuracyMethod === "error-tier"
      ? tiers[tiers.length - 1]?.percentage ?? 0
      : accuracyPercentage;
  const adhocPercentage = maxTeamTaskCount
    ? (completedTaskCount / maxTeamTaskCount) * 100
    : 0;
  const auditPercentage = config.monthlyAuditTarget
    ? Math.min((auditedLeadCount / config.monthlyAuditTarget) * 100, 100)
    : 0;
  const components = {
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
    components,
    kpiPoints: round(Object.values(components).reduce((total, points) => total + points, 0)),
  };
};

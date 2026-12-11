import test from "node:test";
import assert from "node:assert/strict";
import {
  addQualityShiftHours,
  calculateAssignmentAuditUploadDelayMinutes,
  calculateAssignmentDownloadDelayMinutes,
  calculateDeliveryPercentage,
  calculateQualityComponentPoints,
  calculateRAFeedbackKpi,
  findQualityTATRule,
  isAssignmentAuditUploadOnTime,
} from "./qualityManagementScoring.js";

const tatRules = [
  { campaignType: "database", minLeads: 1, maxLeads: 499, hours: 24 },
  { campaignType: "database", minLeads: 500, maxLeads: 3000, hours: 24 },
  { campaignType: "database", minLeads: 3001, maxLeads: 10000, hours: 36 },
  { campaignType: "database", minLeads: 10001, maxLeads: 15000, hours: 48 },
  { campaignType: "day-to-day", minLeads: 1, maxLeads: 49, hours: 1 },
  { campaignType: "day-to-day", minLeads: 50, maxLeads: 100, hours: 1.5 },
  { campaignType: "day-to-day", minLeads: 1501, maxLeads: 2000, hours: 4.5 },
];

test("Quality TAT rules include the specified lead-count boundaries", () => {
  assert.equal(findQualityTATRule(tatRules, "database", 499).hours, 24);
  assert.equal(findQualityTATRule(tatRules, "database", 500).hours, 24);
  assert.equal(findQualityTATRule(tatRules, "database", 3000).hours, 24);
  assert.equal(findQualityTATRule(tatRules, "database", 3001).hours, 36);
  assert.equal(findQualityTATRule(tatRules, "database", 15000).hours, 48);
  assert.equal(findQualityTATRule(tatRules, "database", 15001), undefined);
  assert.equal(findQualityTATRule(tatRules, "day-to-day", 49).hours, 1);
  assert.equal(findQualityTATRule(tatRules, "day-to-day", 50).hours, 1.5);
  assert.equal(findQualityTATRule(tatRules, "day-to-day", 2000).hours, 4.5);
});

test("assignment download delay is measured from assignment to first download", () => {
  assert.equal(
    calculateAssignmentDownloadDelayMinutes({
      assignedAt: "2026-12-10T14:52:00.000Z",
      downloadedAt: "2026-12-11T14:00:00.000Z",
    }),
    488,
  );
  assert.equal(
    calculateAssignmentDownloadDelayMinutes({
      assignedAt: "2026-12-10T09:00:00.000Z",
      downloadedAt: null,
    }),
    null,
  );
});

test("audit upload delay is zero on time and measures only time past the deadline", () => {
  assert.equal(
    calculateAssignmentAuditUploadDelayMinutes({
      dueAt: "2026-12-10T16:52:00.000Z",
      auditFileUploads: [
        { uploadedAt: "2026-12-10T17:52:00.000Z" },
      ],
    }),
    60,
  );
  assert.equal(
    calculateAssignmentAuditUploadDelayMinutes({
      dueAt: "2026-12-10T17:52:00.000Z",
      auditFileUploads: [{ uploadedAt: "2026-12-10T17:22:00.000Z" }],
    }),
    0,
  );
  assert.equal(
    isAssignmentAuditUploadOnTime({
      dueAt: "2026-12-10T17:52:00.000Z",
      auditFileUploads: [{ uploadedAt: "2026-12-10T17:22:00.000Z" }],
    }),
    true,
  );
  assert.equal(
    isAssignmentAuditUploadOnTime({
      dueAt: "2026-12-10T16:52:00.000Z",
      auditFileUploads: [{ uploadedAt: "2026-12-10T17:52:00.000Z" }],
    }),
    false,
  );
  assert.equal(
    calculateAssignmentAuditUploadDelayMinutes({
      dueAt: "2026-12-10T16:52:00.000Z",
      auditFileUploads: [],
    }),
    null,
  );
});

test("monthly RA feedback points count unique half-month slots and deduct verified errors", () => {
  const config = {
    requiredPerResource: 2,
    maxPoints: 10,
    incorrectPenalty: 2,
    missedFeedbackTiers: [
      { maxMissed: 0, points: 10 },
      { maxMissed: 1, points: 9 },
      { maxMissed: 2, points: 8 },
      { maxMissed: 3, points: 7 },
      { maxMissed: 4, points: 6 },
      { maxMissed: null, points: 0 },
    ],
  };
  const result = calculateRAFeedbackKpi({
    assignedResourceCount: 2,
    entries: [
      { resourceId: "ra-1", cycle: "first_half", reviewStatus: "correct" },
      { resourceId: "ra-1", cycle: "first_half", reviewStatus: "incorrect" },
      { resourceId: "ra-1", cycle: "second_half", reviewStatus: "correct" },
      { resourceId: "ra-2", cycle: "first_half", reviewStatus: "pending" },
    ],
    config,
  });

  assert.deepEqual(result, {
    assignedResources: 2,
    requiredFeedbacks: 4,
    feedbackGiven: 3,
    missedFeedbacks: 1,
    incorrectFeedbackCount: 1,
    maxPoints: 10,
    points: 7,
  });
});

test("Quality TAT counts only the 6:30 PM–3:30 AM Asia/Kolkata shift", () => {
  assert.equal(
    addQualityShiftHours("2026-12-10T14:52:00.000Z", 12).toISOString(),
    "2026-12-11T17:52:00.000Z",
  );
  assert.equal(
    addQualityShiftHours("2026-12-10T22:00:00.000Z", 1).toISOString(),
    "2026-12-11T14:00:00.000Z",
  );
});

test("Quality TAT calculations use the configured shift window", () => {
  assert.equal(
    addQualityShiftHours(
      "2026-12-10T14:30:00.000Z",
      1,
      { shiftStartTime: "20:00", shiftEndTime: "04:00" },
    ).toISOString(),
    "2026-12-10T15:30:00.000Z",
  );
});

test("Quality delivery score counts unfinished assignments as not on time", () => {
  const result = calculateDeliveryPercentage([
    {
      status: "approved",
      submittedAt: "2026-12-10T09:00:00.000Z",
      dueAt: "2026-12-10T10:00:00.000Z",
    },
    { status: "in_progress", submittedAt: null, dueAt: "2026-12-10T10:00:00.000Z" },
    {
      status: "approved",
      submittedAt: "2026-12-10T11:00:00.000Z",
      dueAt: "2026-12-10T10:00:00.000Z",
    },
  ]);
  assert.equal(result.eligibleFiles, 3);
  assert.equal(result.onTimeFiles, 1);
  assert.ok(Math.abs(result.percentage - 100 / 3) < 1e-12);
});

test("Quality KPI points cap productivity, deduct confirmed escalations, and gate attendance", () => {
  const result = calculateQualityComponentPoints({
    config: {
      deliveryPoints: 35,
      accuracyPoints: 12,
      escalationPoints: 12,
      adHocPoints: 20,
      auditPoints: 20,
      attendancePoints: 1,
      monthlyAuditTarget: 5000,
      accuracyMethod: "lead-based",
      accuracyTiers: [],
    },
    deliveryPercentage: 80,
    accuracyPercentage: 90,
    totalErrors: 10,
    escalationCount: 5,
    completedTaskCount: 3,
    maxTeamTaskCount: 4,
    auditedLeadCount: 6000,
    attendancePercentage: 89.99,
  });

  assert.deepEqual(result.components, {
    delivery: 28,
    accuracy: 10.8,
    escalation: 0,
    adHocTasks: 15,
    fileAuditing: 20,
    attendance: 0,
  });
  assert.equal(result.auditPercentage, 100);
  assert.equal(result.kpiPoints, 73.8);
});

test("Quality error-tier scoring uses the highest configured tier not exceeding the error count", () => {
  const result = calculateQualityComponentPoints({
    config: {
      deliveryPoints: 0,
      accuracyPoints: 12,
      escalationPoints: 0,
      adHocPoints: 0,
      auditPoints: 0,
      attendancePoints: 0,
      monthlyAuditTarget: 0,
      accuracyMethod: "error-tier",
      accuracyTiers: [
        { errors: 0, percentage: 100 },
        { errors: 2, percentage: 82 },
        { errors: 1, percentage: 92 },
      ],
    },
    deliveryPercentage: 0,
    accuracyPercentage: 99,
    totalErrors: 2,
    escalationCount: 0,
    completedTaskCount: 0,
    maxTeamTaskCount: 0,
    auditedLeadCount: 0,
    attendancePercentage: 0,
  });

  assert.equal(result.scoredAccuracyPercentage, 82);
  assert.equal(result.components.accuracy, 9.84);
});

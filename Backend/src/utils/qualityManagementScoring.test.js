import test from "node:test";
import assert from "node:assert/strict";
import {
  addQualityShiftHours,
  calculateAssignmentAuditUploadDelayMinutes,
  calculateAssignmentDownloadDelayMinutes,
  calculateCompletedTenureMonths,
  calculateDeliveryPercentage,
  calculateQualityComponentPoints,
  calculateRAFeedbackKpi,
  calculateSeniorReviewedLeadCount,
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

test("incentive tenure uses completed calendar months", () => {
  const joinedAt = "2026-09-18T14:30:00.000Z";
  assert.equal(
    calculateCompletedTenureMonths(
      joinedAt,
      "2026-12-18T14:29:59.999Z",
    ),
    2,
  );
  assert.equal(
    calculateCompletedTenureMonths(
      joinedAt,
      "2026-12-18T14:30:00.000Z",
    ),
    3,
  );
  assert.equal(
    calculateCompletedTenureMonths(
      "2026-01-31T12:00:00.000Z",
      "2026-02-28T12:00:00.000Z",
    ),
    1,
  );
});

test("Senior QA audit volume counts leads only after a recorded review", () => {
  const auditedLeads = calculateSeniorReviewedLeadCount([
    {
      seniorReviewedAt: "2026-12-10T12:00:00.000Z",
      assignedLeadCount: 400,
      fileId: { leadCount: 1000 },
    },
    {
      seniorReviewedAt: null,
      assignedLeadCount: 700,
      fileId: { leadCount: 700 },
    },
    {
      seniorReviewedAt: "2026-12-11T12:00:00.000Z",
      assignedLeadCount: null,
      fileId: { leadCount: 300 },
    },
  ]);

  assert.equal(auditedLeads, 700);
});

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

test("Quality Analyst appraisal and incentive components use the FY 2027-28 weights", () => {
  const result = calculateQualityComponentPoints({
    config: {
      designation: "Quality Analyst",
      kpiDeliveryPoints: 30,
      kpiAccuracyPoints: 15,
      kpiEscalationPoints: 10,
      kpiAdHocPoints: 20,
      kpiQualityOperationalImpactPoints: 4,
      kpiRaFeedbackPoints: 10,
      kpiLearningPoints: 5,
      kpiAttendancePoints: 1,
      kpiManagerPoints: 5,
      kpiErrorRatePoints: 0,
      kpiTeamMoralePoints: 0,
      incentiveDeliveryPoints: 30,
      incentiveAccuracyPoints: 15,
      incentiveEscalationPoints: 10,
      incentiveAdHocPoints: 20,
      incentiveAuditPoints: 24,
      incentiveAttendancePoints: 1,
      monthlyAuditTarget: 5000,
      accuracyMethod: "lead-based",
      accuracyTiers: [],
    },
    deliveryPercentage: 80,
    accuracyPercentage: 90,
    totalErrors: 0,
    escalationCount: 0,
    completedTaskCount: 3,
    maxTeamTaskCount: 4,
    auditedLeadCount: 6000,
    attendancePercentage: 89,
    feedbackKpi: { points: 9, maxPoints: 10 },
    managerPoints: 5,
    reportingQualityChecklist: {
      clarityOfComments: true,
      properRca: true,
      completenessOfFields: true,
      correctErrorCategorization: true,
    },
  });

  assert.deepEqual(result.components, {
    delivery: 24,
    accuracy: 15,
    clientEscalation: 10,
    adHocTasks: 15,
    qualityOperationalImpact: 4,
    raFeedback: 9,
    learning: 5,
    attendance: 0,
    manager: 5,
  });
  assert.deepEqual(result.incentiveComponents, {
    delivery: 24,
    accuracy: 15,
    clientEscalation: 10,
    adHocTasks: 15,
    fileAuditing: 24,
    attendance: 0,
  });
  assert.equal(result.kpiPoints, 87);
  assert.equal(result.incentivePoints, 88);
});

test("Quality Analyst reporting checklist awards one configured point per item", () => {
  const config = {
    designation: "Quality Analyst",
    kpiDeliveryPoints: 0,
    kpiAccuracyPoints: 0,
    kpiEscalationPoints: 0,
    kpiAdHocPoints: 0,
    kpiQualityOperationalImpactPoints: 4,
    kpiRaFeedbackPoints: 0,
    kpiLearningPoints: 5,
    kpiAttendancePoints: 0,
    kpiManagerPoints: 0,
    kpiErrorRatePoints: 0,
    kpiTeamMoralePoints: 0,
    incentiveDeliveryPoints: 0,
    incentiveAccuracyPoints: 0,
    incentiveEscalationPoints: 0,
    incentiveAdHocPoints: 0,
    incentiveAuditPoints: 0,
    incentiveAttendancePoints: 0,
    monthlyAuditTarget: 0,
    accuracyMethod: "error-tier",
    accuracyTiers: [{ errors: 0, percentage: 100 }],
  };
  const checklistFields = [
    "clarityOfComments",
    "properRca",
    "completenessOfFields",
    "correctErrorCategorization",
  ];
  const earnedPoints = [0, 1, 2, 3, 4].map((completedCount) => {
    const reportingQualityChecklist = Object.fromEntries(
      checklistFields.map((field, index) => [
        field,
        index < completedCount,
      ]),
    );
    return calculateQualityComponentPoints({
      config,
      deliveryPercentage: 0,
      accuracyPercentage: 100,
      totalErrors: 0,
      escalationCount: 0,
      completedTaskCount: 0,
      maxTeamTaskCount: 0,
      auditedLeadCount: 0,
      attendancePercentage: 0,
      reportingQualityChecklist,
    }).components.qualityOperationalImpact;
  });

  assert.deepEqual(earnedPoints, [0, 1, 2, 3, 4]);
});

test("QA and Senior QA learning levels earn the exact matrix points", () => {
  const expectedPoints = [5, 4, 3, 2.5, 0];
  const learningLevels = [100, 80, 50, 25, 0];
  ["Quality Analyst", "Senior Quality Analyst"].forEach((designation) => {
    const config = {
      designation,
      kpiDeliveryPoints: 0,
      kpiAccuracyPoints: 0,
      kpiEscalationPoints: 0,
      kpiAdHocPoints: 0,
      kpiQualityOperationalImpactPoints: 0,
      kpiRaFeedbackPoints: 0,
      kpiLearningPoints: 5,
      kpiAttendancePoints: 0,
      kpiManagerPoints: 0,
      kpiErrorRatePoints: 0,
      kpiTeamMoralePoints: 0,
      incentiveDeliveryPoints: 0,
      incentiveAccuracyPoints: 0,
      incentiveEscalationPoints: 0,
      incentiveAdHocPoints: 0,
      incentiveAuditPoints: 0,
      incentiveAttendancePoints: 0,
      monthlyAuditTarget: 0,
      accuracyMethod: "error-tier",
      accuracyTiers: [{ errors: 0, percentage: 100 }],
    };
    const earnedPoints = learningLevels.map((learningPercentage) =>
      calculateQualityComponentPoints({
        config,
        deliveryPercentage: 0,
        accuracyPercentage: 100,
        totalErrors: 0,
        escalationCount: 0,
        completedTaskCount: 0,
        maxTeamTaskCount: 0,
        auditedLeadCount: 0,
        attendancePercentage: 0,
        learningPercentage,
      }).components.learning,
    );

    assert.deepEqual(earnedPoints, expectedPoints);
  });
});

test("Quality Analyst accuracy tiers score both appraisal and incentive from monthly errors", () => {
  const expectedAccuracyPoints = [15, 13.8, 12, 9.75, 6.75, 3, 0, 0];
  expectedAccuracyPoints.forEach((expectedPoints, errors) => {
    const result = calculateQualityComponentPoints({
      config: {
        designation: "Quality Analyst",
        kpiDeliveryPoints: 30,
        kpiAccuracyPoints: 15,
        kpiEscalationPoints: 10,
        kpiAdHocPoints: 20,
        kpiQualityOperationalImpactPoints: 4,
        kpiRaFeedbackPoints: 10,
        kpiLearningPoints: 5,
        kpiAttendancePoints: 1,
        kpiManagerPoints: 5,
        kpiErrorRatePoints: 0,
        kpiTeamMoralePoints: 0,
        incentiveDeliveryPoints: 30,
        incentiveAccuracyPoints: 15,
        incentiveEscalationPoints: 10,
        incentiveAdHocPoints: 20,
        incentiveAuditPoints: 24,
        incentiveAttendancePoints: 1,
        monthlyAuditTarget: 5000,
        accuracyMethod: "lead-based",
        accuracyTiers: [],
      },
      deliveryPercentage: 0,
      accuracyPercentage: 100,
      totalErrors: errors,
      escalationCount: 0,
      completedTaskCount: 0,
      maxTeamTaskCount: 0,
      auditedLeadCount: 0,
      attendancePercentage: 0,
    });

    assert.equal(result.components.accuracy, expectedPoints);
    assert.equal(result.incentiveComponents.accuracy, expectedPoints);
  });
});

test("Quality Analyst escalation deductions stack by severity and do not go below zero", () => {
  const config = {
    designation: "Quality Analyst",
    kpiDeliveryPoints: 30,
    kpiAccuracyPoints: 15,
    kpiEscalationPoints: 10,
    kpiAdHocPoints: 20,
    kpiQualityOperationalImpactPoints: 4,
    kpiRaFeedbackPoints: 10,
    kpiLearningPoints: 5,
    kpiAttendancePoints: 1,
    kpiManagerPoints: 5,
    kpiErrorRatePoints: 0,
    kpiTeamMoralePoints: 0,
    incentiveDeliveryPoints: 30,
    incentiveAccuracyPoints: 15,
    incentiveEscalationPoints: 10,
    incentiveAdHocPoints: 20,
    incentiveAuditPoints: 24,
    incentiveAttendancePoints: 1,
    monthlyAuditTarget: 5000,
    accuracyMethod: "error-tier",
    accuracyTiers: [],
  };
  const base = {
    config,
    deliveryPercentage: 0,
    accuracyPercentage: 100,
    totalErrors: 0,
    escalationCount: 0,
    completedTaskCount: 0,
    maxTeamTaskCount: 0,
    auditedLeadCount: 0,
    attendancePercentage: 0,
  };
  const minor = calculateQualityComponentPoints({
    ...base,
    minorEscalationCount: 1,
  });
  const major = calculateQualityComponentPoints({
    ...base,
    majorEscalationCount: 1,
  });
  const stacked = calculateQualityComponentPoints({
    ...base,
    minorEscalationCount: 1,
    majorEscalationCount: 1,
  });

  assert.equal(minor.components.clientEscalation, 5);
  assert.equal(minor.incentiveComponents.clientEscalation, 5);
  assert.equal(major.components.clientEscalation, 0);
  assert.equal(major.incentiveComponents.clientEscalation, 0);
  assert.equal(stacked.components.clientEscalation, 0);
  assert.equal(stacked.incentiveComponents.clientEscalation, 0);
});

test("Senior Quality Analyst appraisal and incentive weights total 100 points", () => {
  const result = calculateQualityComponentPoints({
    config: {
      designation: "Senior Quality Analyst",
      kpiDeliveryPoints: 30,
      kpiAccuracyPoints: 15,
      kpiEscalationPoints: 10,
      kpiAdHocPoints: 20,
      kpiQualityOperationalImpactPoints: 0,
      kpiRaFeedbackPoints: 0,
      kpiLearningPoints: 5,
      kpiAttendancePoints: 1,
      kpiManagerPoints: 5,
      kpiErrorRatePoints: 4,
      kpiTeamMoralePoints: 10,
      incentiveDeliveryPoints: 30,
      incentiveAccuracyPoints: 15,
      incentiveEscalationPoints: 10,
      incentiveAdHocPoints: 20,
      incentiveAuditPoints: 24,
      incentiveAttendancePoints: 1,
      monthlyAuditTarget: 5000,
      accuracyMethod: "error-tier",
      accuracyTiers: [
        { errors: 0, percentage: 100 },
        { errors: 1, percentage: 92 },
        { errors: 2, percentage: 80 },
        { errors: 3, percentage: 65 },
        { errors: 4, percentage: 45 },
        { errors: 5, percentage: 20 },
        { errors: 6, percentage: 0 },
      ],
    },
    deliveryPercentage: 100,
    accuracyPercentage: 100,
    totalErrors: 0,
    escalationCount: 0,
    completedTaskCount: 1,
    maxTeamTaskCount: 1,
    auditedLeadCount: 5000,
    attendancePercentage: 100,
    managerPoints: 5,
    learningPercentage: 100,
    teamSatisfactionPercentage: 100,
    engagementActivitiesPercentage: 100,
  });

  assert.equal(result.kpiPoints, 100);
  assert.equal(result.incentivePoints, 100);
  assert.equal(result.components.clientEscalation, 10);
  assert.equal(result.incentiveComponents.clientEscalation, 10);
});

test("Senior Quality Analyst accuracy, escalation, error-rate, and morale follow the matrix", () => {
  const config = {
    designation: "Senior Quality Analyst",
    kpiDeliveryPoints: 0,
    kpiAccuracyPoints: 15,
    kpiEscalationPoints: 10,
    kpiAdHocPoints: 0,
    kpiLearningPoints: 0,
    kpiAttendancePoints: 0,
    kpiManagerPoints: 0,
    kpiErrorRatePoints: 4,
    kpiTeamMoralePoints: 10,
    incentiveDeliveryPoints: 0,
    incentiveAccuracyPoints: 15,
    incentiveEscalationPoints: 10,
    incentiveAdHocPoints: 0,
    incentiveAuditPoints: 0,
    incentiveAttendancePoints: 0,
    monthlyAuditTarget: 0,
    accuracyMethod: "error-tier",
    accuracyTiers: [
      { errors: 0, percentage: 100 },
      { errors: 1, percentage: 92 },
      { errors: 2, percentage: 80 },
      { errors: 3, percentage: 65 },
      { errors: 4, percentage: 45 },
      { errors: 5, percentage: 20 },
      { errors: 6, percentage: 0 },
    ],
  };
  const base = {
    config,
    deliveryPercentage: 0,
    accuracyPercentage: 100,
    escalationCount: 0,
    completedTaskCount: 0,
    maxTeamTaskCount: 0,
    attendancePercentage: 0,
  };
  const scored = (totalErrors, auditedLeadCount, overrides = {}) =>
    calculateQualityComponentPoints({
      ...base,
      totalErrors,
      auditedLeadCount,
      ...overrides,
    });

  const errorResults = [0, 1, 2, 3, 4, 5].map((errors) =>
    scored(errors, 100),
  );
  assert.deepEqual(
    errorResults.map((result) => result.components.errorRate),
    [4, 2, 2, 1, 1, 0],
  );
  assert.deepEqual(
    errorResults.map((result) => result.components.accuracy),
    [15, 13.8, 12, 9.75, 6.75, 3],
  );
  assert.equal(scored(0, 0).components.errorRate, 0);
  assert.equal(scored(0, 0).errorRatePercentage, null);

  const morale = scored(0, 100, {
    teamSatisfactionPercentage: 80,
    engagementActivitiesPercentage: 60,
    minorEscalationCount: 1,
  });
  assert.equal(morale.scoredAccuracyPercentage, 100);
  assert.equal(morale.components.accuracy, 15);
  assert.equal(morale.components.clientEscalation, 5);
  assert.equal(morale.incentiveComponents.clientEscalation, 5);
  assert.equal(morale.components.teamMorale, 7);
  assert.equal(morale.teamMoralePercentage, 70);
  const majorEscalation = scored(0, 100, { majorEscalationCount: 1 });
  assert.equal(majorEscalation.components.clientEscalation, 0);
  assert.equal(majorEscalation.incentiveComponents.clientEscalation, 0);
});

test("Quality manager points are capped at five and included in KPI", () => {
  const result = calculateQualityComponentPoints({
    config: {
      designation: "Quality Analyst",
      kpiDeliveryPoints: 35,
      kpiAccuracyPoints: 20,
      kpiAdHocPoints: 20,
      kpiQualityOperationalImpactPoints: 4,
      kpiRaFeedbackPoints: 10,
      kpiLearningPoints: 5,
      kpiAttendancePoints: 1,
      kpiManagerPoints: 5,
      kpiErrorRatePoints: 0,
      kpiTeamMoralePoints: 0,
      incentiveDeliveryPoints: 35,
      incentiveAccuracyPoints: 24,
      incentiveAdHocPoints: 20,
      incentiveAuditPoints: 20,
      incentiveAttendancePoints: 1,
      monthlyAuditTarget: 5000,
      accuracyMethod: "lead-based",
      accuracyTiers: [],
    },
    deliveryPercentage: 0,
    accuracyPercentage: 0,
    totalErrors: 0,
    escalationCount: 0,
    completedTaskCount: 0,
    maxTeamTaskCount: 0,
    auditedLeadCount: 0,
    attendancePercentage: 0,
    managerPoints: 7,
  });

  assert.equal(result.components.manager, 5);
  assert.equal(result.managerPoints, 5);
});

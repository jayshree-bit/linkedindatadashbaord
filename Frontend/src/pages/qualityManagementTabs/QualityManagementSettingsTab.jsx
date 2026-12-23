import { useState } from "react";
import {
  getQualityCampaignWorkTypes,
  QUALITY_CAMPAIGN_TYPES,
} from "../../constants/qualityCampaignTypes";

const roundPoints = (value) =>
  Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const pointText = (value) => Number(value || 0).toFixed(2);
const idOf = (value) => String(value?._id || value || "");
const personName = (person) =>
  person?.name ||
  person?.username ||
  person?.employeeCode ||
  person?.email ||
  "—";

const DEFAULT_DUMMY_PREVIEW_INPUTS = {
  deliveryPercentage: 100,
  errors: 2,
  minorEscalations: 0,
  majorEscalations: 0,
  adhocPercentage: 95,
  auditedLeads: 4095,
  attendancePercentage: 90,
  learningPercentage: 80,
  managerPoints: 4,
  reportingQualityItems: 3,
  raFeedbackPoints: 8,
  teamMoralePercentage: 85,
};
const DUMMY_PREVIEW_FIELDS = [
  ["deliveryPercentage", "Delivery percentage", 0, 100, 0.25],
  ["errors", "Confirmed errors", 0, 10000000, 1],
  ["minorEscalations", "Minor escalations", 0, 10000000, 1],
  ["majorEscalations", "Major escalations", 0, 10000000, 1],
  ["adhocPercentage", "Ad-hoc performance percentage", 0, 100, 0.25],
  ["auditedLeads", "Leads audited", 0, 10000000, 1],
  ["attendancePercentage", "Attendance percentage", 0, 100, 0.25],
  ["learningPercentage", "Learning percentage", 0, 100, 0.25],
  ["managerPoints", "Manager points", 0, 100, 0.25],
  ["reportingQualityItems", "Reporting checklist items met (of 4)", 0, 4, 1],
  ["raFeedbackPoints", "RA feedback points (of 10)", 0, 10, 0.25],
  ["teamMoralePercentage", "Team morale percentage", 0, 100, 0.25],
];

const getDummyKpiPreview = (config, inputs, sampleAmount) => {
  const isQualityAnalyst = config.designation === "Quality Analyst";
  const inputValue = (key, min, max, integer = false) => {
    const value = Number(inputs[key]);
    const normalized = Math.min(
      max,
      Math.max(min, Number.isFinite(value) ? value : DEFAULT_DUMMY_PREVIEW_INPUTS[key]),
    );
    return integer ? Math.floor(normalized) : normalized;
  };
  const deliveryPercentage = inputValue("deliveryPercentage", 0, 100);
  const errors = inputValue("errors", 0, 10000000, true);
  const minorEscalations = inputValue("minorEscalations", 0, 10000000, true);
  const majorEscalations = inputValue("majorEscalations", 0, 10000000, true);
  const adhocPercentage = inputValue("adhocPercentage", 0, 100);
  const auditedLeads = inputValue("auditedLeads", 0, 10000000);
  const attendancePercentage = inputValue("attendancePercentage", 0, 100);
  const learningPercentage = inputValue("learningPercentage", 0, 100);
  const managerInputPoints = inputValue("managerPoints", 0, 100);
  const reportingQualityItems = inputValue("reportingQualityItems", 0, 4, true);
  const raFeedbackPoints = inputValue("raFeedbackPoints", 0, 10);
  const teamMoralePercentage = inputValue("teamMoralePercentage", 0, 100);
  const reportingQualityLabel =
    `Reporting quality (${reportingQualityItems}/4)`;
  const raFeedbackLabel = `RA feedback (${raFeedbackPoints}/10)`;
  const monthlyAuditTarget = Number(config.monthlyAuditTarget || 0);
  const accuracyPercentage = isQualityAnalyst
    ? [100, 92, 80, 65, 45, 20, 0][Math.min(errors, 6)]
    : config.accuracyMethod === "error-tier"
      ? [...(config.accuracyTiers || [])]
          .sort((left, right) => Number(left.errors) - Number(right.errors))
          .filter((tier) => Number(tier.errors) <= errors)
          .pop()?.percentage || 0
      : auditedLeads > 0
        ? Math.max(0, ((auditedLeads - errors) / auditedLeads) * 100)
        : 0;
  const errorRate = auditedLeads > 0 ? (errors / auditedLeads) * 100 : null;
  const errorRatePoints = Number(config.kpiErrorRatePoints || 0);
  const appraisalErrorRatePoints = errorRate == null
    ? 0
    : errorRate === 0
      ? errorRatePoints
      : errorRate <= 2
        ? errorRatePoints / 2
        : errorRate <= 4
          ? errorRatePoints / 4
          : 0;
  const escalationDeduction =
    minorEscalations * 5 + majorEscalations * 10;
  const appraisalEscalationPoints = Math.max(
    0,
    Number(config.kpiEscalationPoints || 0) - escalationDeduction,
  );
  const incentiveEscalationPoints = Math.max(
    0,
    Number(config.incentiveEscalationPoints || 0) - escalationDeduction,
  );
  const learningTierRatios = new Map([
    [100, 1],
    [80, 0.8],
    [50, 0.6],
    [25, 0.5],
    [0, 0],
  ]);
  const learningPointRatio =
    learningTierRatios.get(learningPercentage) ?? learningPercentage / 100;
  const learningPoints =
    learningPointRatio * Number(config.kpiLearningPoints || 0);
  const managerPoints = Math.min(
    managerInputPoints,
    Number(config.kpiManagerPoints || 0),
  );
  const attendancePoints =
    attendancePercentage >= 90 ? Number(config.kpiAttendancePoints || 0) : 0;
  const auditPercentage = monthlyAuditTarget > 0
    ? Math.min((auditedLeads / monthlyAuditTarget) * 100, 100)
    : 0;
  const appraisalComponents = isQualityAnalyst
    ? {
        Delivery: roundPoints(
          (deliveryPercentage / 100) * Number(config.kpiDeliveryPoints || 0),
        ),
        Accuracy: roundPoints(
          (accuracyPercentage / 100) * Number(config.kpiAccuracyPoints || 0),
        ),
        "Client escalation": roundPoints(appraisalEscalationPoints),
        "Ad-hoc tasks": roundPoints(
          (adhocPercentage / 100) * Number(config.kpiAdHocPoints || 0),
        ),
        [reportingQualityLabel]: roundPoints(
          (reportingQualityItems / 4) *
            Number(config.kpiQualityOperationalImpactPoints || 0),
        ),
        [raFeedbackLabel]: roundPoints(
          (raFeedbackPoints / 10) * Number(config.kpiRaFeedbackPoints || 0),
        ),
        Learning: roundPoints(learningPoints),
        Attendance: attendancePoints,
        Manager: managerPoints,
      }
    : {
        Delivery: roundPoints(
          (deliveryPercentage / 100) * Number(config.kpiDeliveryPoints || 0),
        ),
        Accuracy: roundPoints(
          (accuracyPercentage / 100) * Number(config.kpiAccuracyPoints || 0),
        ),
        "Client escalation": roundPoints(appraisalEscalationPoints),
        "Ad-hoc tasks": roundPoints(
          (adhocPercentage / 100) * Number(config.kpiAdHocPoints || 0),
        ),
        "Error rate": roundPoints(appraisalErrorRatePoints),
        [`Team morale (${teamMoralePercentage}%)`]: roundPoints(
          (teamMoralePercentage / 100) *
            Number(config.kpiTeamMoralePoints || 0),
        ),
        Learning: roundPoints(learningPoints),
        Attendance: attendancePoints,
        Manager: managerPoints,
      };
  const kpiDeliveryPoints = Number(config.kpiDeliveryPoints || 0);
  const kpiAccuracyPoints = Number(config.kpiAccuracyPoints || 0);
  const kpiEscalationPoints = Number(config.kpiEscalationPoints || 0);
  const kpiAdHocPoints = Number(config.kpiAdHocPoints || 0);
  const kpiLearningPoints = Number(config.kpiLearningPoints || 0);
  const kpiAttendancePoints = Number(config.kpiAttendancePoints || 0);
  const kpiManagerPoints = Number(config.kpiManagerPoints || 0);
  const incentiveDeliveryPoints = Number(config.incentiveDeliveryPoints || 0);
  const incentiveAccuracyPoints = Number(config.incentiveAccuracyPoints || 0);
  const incentiveEscalationBasePoints = Number(config.incentiveEscalationPoints || 0);
  const incentiveAdHocPoints = Number(config.incentiveAdHocPoints || 0);
  const incentiveAuditPoints = Number(config.incentiveAuditPoints || 0);
  const incentiveAttendancePoints = Number(config.incentiveAttendancePoints || 0);
  const incentiveComponents = {
    Delivery: roundPoints(
      (deliveryPercentage / 100) * incentiveDeliveryPoints,
    ),
    Accuracy: roundPoints(
      (accuracyPercentage / 100) * incentiveAccuracyPoints,
    ),
    "Client escalation": roundPoints(incentiveEscalationPoints),
    "Ad-hoc tasks": roundPoints(
      (adhocPercentage / 100) * incentiveAdHocPoints,
    ),
    "File auditing": roundPoints(
      (auditPercentage / 100) * incentiveAuditPoints,
    ),
    Attendance:
      attendancePercentage >= 90 ? incentiveAttendancePoints : 0,
  };
  const appraisalFormulas = isQualityAnalyst
    ? {
        Delivery: `${pointText(deliveryPercentage)}% × ${pointText(kpiDeliveryPoints)} = ${pointText(appraisalComponents.Delivery)} points`,
        Accuracy: `${pointText(accuracyPercentage)}% × ${pointText(kpiAccuracyPoints)} = ${pointText(appraisalComponents.Accuracy)} points`,
        "Client escalation": `max(0, ${pointText(kpiEscalationPoints)} − ${minorEscalations} minor × 5 − ${majorEscalations} major × 10) = ${pointText(appraisalComponents["Client escalation"])} points`,
        "Ad-hoc tasks": `${pointText(adhocPercentage)}% × ${pointText(kpiAdHocPoints)} = ${pointText(appraisalComponents["Ad-hoc tasks"])} points`,
        [reportingQualityLabel]: `${reportingQualityItems} ÷ 4 × ${pointText(config.kpiQualityOperationalImpactPoints)} = ${pointText(appraisalComponents[reportingQualityLabel])} points`,
        [raFeedbackLabel]: `${pointText(raFeedbackPoints)} ÷ 10 × ${pointText(config.kpiRaFeedbackPoints)} = ${pointText(appraisalComponents[raFeedbackLabel])} points`,
        Learning: `${pointText(learningPointRatio * 100)}% learning score × ${pointText(kpiLearningPoints)} = ${pointText(appraisalComponents.Learning)} points`,
        Attendance: `${pointText(attendancePercentage)}% attendance ${attendancePercentage >= 90 ? "meets" : "is below"} target = ${pointText(appraisalComponents.Attendance)} points`,
        Manager: `min(${pointText(managerInputPoints)}, ${pointText(kpiManagerPoints)}) = ${pointText(appraisalComponents.Manager)} points`,
      }
    : {
        Delivery: `${pointText(deliveryPercentage)}% × ${pointText(kpiDeliveryPoints)} = ${pointText(appraisalComponents.Delivery)} points`,
        Accuracy: `${pointText(accuracyPercentage)}% × ${pointText(kpiAccuracyPoints)} = ${pointText(appraisalComponents.Accuracy)} points`,
        "Client escalation": `max(0, ${pointText(kpiEscalationPoints)} − ${minorEscalations} minor × 5 − ${majorEscalations} major × 10) = ${pointText(appraisalComponents["Client escalation"])} points`,
        "Ad-hoc tasks": `${pointText(adhocPercentage)}% × ${pointText(kpiAdHocPoints)} = ${pointText(appraisalComponents["Ad-hoc tasks"])} points`,
        "Error rate": errorRate == null
          ? `No audited leads = ${pointText(appraisalComponents["Error rate"])} points`
          : `${errors} ÷ ${auditedLeads.toLocaleString("en-US")} × 100 = ${pointText(errorRate)}%; ${errorRate === 0 ? "0% earns full" : errorRate <= 2 ? "up to 2% earns half" : errorRate <= 4 ? "up to 4% earns one quarter" : "over 4% earns 0"} of ${pointText(errorRatePoints)} = ${pointText(appraisalComponents["Error rate"])} points`,
        [`Team morale (${teamMoralePercentage}%)`]: `${pointText(teamMoralePercentage)}% × ${pointText(config.kpiTeamMoralePoints)} = ${pointText(appraisalComponents[`Team morale (${teamMoralePercentage}%)`])} points`,
        Learning: `${pointText(learningPointRatio * 100)}% learning score × ${pointText(kpiLearningPoints)} = ${pointText(appraisalComponents.Learning)} points`,
        Attendance: `${pointText(attendancePercentage)}% attendance ${attendancePercentage >= 90 ? "meets" : "is below"} target = ${pointText(appraisalComponents.Attendance)} points`,
        Manager: `min(${pointText(managerInputPoints)}, ${pointText(kpiManagerPoints)}) = ${pointText(appraisalComponents.Manager)} points`,
      };
  const incentiveFormulas = {
    Delivery: `${pointText(deliveryPercentage)}% × ${pointText(incentiveDeliveryPoints)} = ${pointText(incentiveComponents.Delivery)} points`,
    Accuracy: `${pointText(accuracyPercentage)}% × ${pointText(incentiveAccuracyPoints)} = ${pointText(incentiveComponents.Accuracy)} points`,
    "Client escalation": `max(0, ${pointText(incentiveEscalationBasePoints)} − ${minorEscalations} minor × 5 − ${majorEscalations} major × 10) = ${pointText(incentiveComponents["Client escalation"])} points`,
    "Ad-hoc tasks": `${pointText(adhocPercentage)}% × ${pointText(incentiveAdHocPoints)} = ${pointText(incentiveComponents["Ad-hoc tasks"])} points`,
    "File auditing": monthlyAuditTarget > 0
      ? `min(${auditedLeads.toLocaleString("en-US")} ÷ ${monthlyAuditTarget.toLocaleString("en-US")} × 100, 100)% × ${pointText(incentiveAuditPoints)} = ${pointText(incentiveComponents["File auditing"])} points`
      : `Monthly audited-lead target is 0, so file-auditing points = ${pointText(incentiveComponents["File auditing"])}`,
    Attendance: `${pointText(attendancePercentage)}% attendance ${attendancePercentage >= 90 ? "meets" : "is below"} target = ${pointText(incentiveComponents.Attendance)} points`,
  };
  const appraisalPoints = roundPoints(
    Object.values(appraisalComponents).reduce((total, points) => total + points, 0),
  );
  const incentivePoints = roundPoints(
    Object.values(incentiveComponents).reduce((total, points) => total + points, 0),
  );
  const appraisalTotalFormula = `${Object.values(appraisalComponents)
    .map(pointText)
    .join(" + ")} = ${pointText(appraisalPoints)} points`;
  const incentiveTotalFormula = `${Object.values(incentiveComponents)
    .map(pointText)
    .join(" + ")} = ${pointText(incentivePoints)} points`;
  const monthlyIncentiveAmount = Math.max(
    0,
    Math.min(
      100000000,
      Number(sampleAmount ?? config.monthlyIncentiveAmount) || 0,
    ),
  );
  const minimumIncentivePoints = Number(config.incentiveMinimumPoints || 0);
  const minimumTenureMonths = Number(config.minimumTenureMonths || 3);
  const passesOtherIncentiveRules =
    monthlyIncentiveAmount > 0 && incentivePoints >= minimumIncentivePoints;
  const eligibleAtThreeMonths =
    passesOtherIncentiveRules && minimumTenureMonths <= 3;
  const samplePayout = eligibleAtThreeMonths
    ? roundPoints((monthlyIncentiveAmount * incentivePoints) / 100)
    : 0;

  return {
    appraisalComponents,
    appraisalFormulas,
    appraisalPoints,
    appraisalTotalFormula,
    incentiveComponents,
    incentiveFormulas,
    incentivePoints,
    incentiveTotalFormula,
    monthlyIncentiveAmount,
    minimumIncentivePoints,
    minimumTenureMonths,
    eligibleAtThreeMonths,
    samplePayout,
  };
};

export default function QualityManagementSettingsTab({ workspace }) {
  const {
    Button,
    Field,
    Input,
    Panel,
    Select,
    Settings,
    addFeedbackTier,
    addTATRule,
    busy,
    formatShiftTime,
    removeFeedbackTier,
    removeTATRule,
    saveSettings,
    setSettings,
    settings,
    updateAccuracyTier,
    updateDesignation,
    updateFeedbackScoring,
    updateFeedbackTier,
    updateTATRule,
    users,
  } = workspace;
  const [dummyInputs, setDummyInputs] = useState(DEFAULT_DUMMY_PREVIEW_INPUTS);
  const [previewAmounts, setPreviewAmounts] = useState({});
  const feedbackMappings = settings.feedbackMappings || [];
  const feedbackResourceOptions = settings.feedbackResourceOptions || [];
  const qualityAnalysts = (users || []).filter(
    (user) => user.designation === "Quality Analyst",
  );
  const updateFeedbackMapping = (index, key, value) => {
    setSettings((current) => ({
      ...current,
      feedbackMappings: (current.feedbackMappings || []).map((mapping, mappingIndex) =>
        mappingIndex === index ? { ...mapping, [key]: value } : mapping,
      ),
    }));
  };
  const addFeedbackMapping = () => {
    setSettings((current) => ({
      ...current,
      feedbackMappings: [
        ...(current.feedbackMappings || []),
        { qaEmployeeId: "", resourceEmployeeId: "" },
      ],
    }));
  };
  const removeFeedbackMapping = (index) => {
    setSettings((current) => ({
      ...current,
      feedbackMappings: (current.feedbackMappings || []).filter(
        (_, mappingIndex) => mappingIndex !== index,
      ),
    }));
  };

  return (
    <form onSubmit={saveSettings} className="space-y-5">
              <Panel title="KPI points and incentive configuration" description="Each designation's KPI weights must total exactly 100 points. Finalized scores retain their saved settings.">
                <div className="grid gap-5 lg:grid-cols-2">
                  {settings.designations.map((config, index) => {
                    const kpiFields = config.designation === "Senior Quality Analyst"
                      ? [
                          ["Delivery", "kpiDeliveryPoints"],
                          ["Accuracy (15 points)", "kpiAccuracyPoints"],
                          ["Client escalation (10 points)", "kpiEscalationPoints"],
                          ["Ad-hoc tasks", "kpiAdHocPoints"],
                          ["Error rate", "kpiErrorRatePoints"],
                          ["Team morale & engagement", "kpiTeamMoralePoints"],
                          ["Learning & skill development", "kpiLearningPoints"],
                          ["Attendance", "kpiAttendancePoints"],
                          ["Manager points", "kpiManagerPoints"],
                        ]
                      : [
                          ["Delivery", "kpiDeliveryPoints"],
                          ["Accuracy (15 points)", "kpiAccuracyPoints"],
                          ["Client escalation (10 points)", "kpiEscalationPoints"],
                          ["Ad-hoc tasks", "kpiAdHocPoints"],
                          ["Reporting quality & documentation", "kpiQualityOperationalImpactPoints"],
                          ["RA feedback & quality communication", "kpiRaFeedbackPoints"],
                          ["Learning & skill development", "kpiLearningPoints"],
                          ["Attendance", "kpiAttendancePoints"],
                          ["Manager points", "kpiManagerPoints"],
                        ];
                    const incentiveFields = [
                      ["Delivery", "incentiveDeliveryPoints"],
                      ["Accuracy (15 points)", "incentiveAccuracyPoints"],
                      ["Client escalation (10 points)", "incentiveEscalationPoints"],
                      ["Ad-hoc tasks", "incentiveAdHocPoints"],
                      ["File auditing", "incentiveAuditPoints"],
                      ["Attendance", "incentiveAttendancePoints"],
                    ];
                    const kpiTotal = kpiFields.reduce((sum, [, field]) => sum + Number(config[field] || 0), 0);
                    const incentiveTotal = incentiveFields.reduce((sum, [, field]) => sum + Number(config[field] || 0), 0);
                    return (
                      <div key={config.designation} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-slate-900 dark:text-white">{config.designation}</h3><span className={`text-sm font-bold ${Math.abs(kpiTotal - 100) < 0.01 ? "text-emerald-600" : "text-rose-600"}`}>KPI total {kpiTotal.toFixed(2)} / 100</span></div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          {kpiFields.map(([label, key]) => <Field key={key} label={`${label} KPI points`}><Input min="0" max="100" step="0.25" type="number" value={config[key]} onChange={(event) => updateDesignation(index, key, event.target.value)} /></Field>)}
                          <Field label="Monthly audited-lead target"><Input min="0" type="number" value={config.monthlyAuditTarget} onChange={(event) => updateDesignation(index, "monthlyAuditTarget", event.target.value)} /></Field>
                          {config.designation === "Quality Analyst" ? (
                            <Field label="QA KPI and incentive accuracy formula">
                              <p className="min-h-10 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                                Fixed error tiers: 0=100%, 1=92%, 2=80%, 3=65%, 4=45%, 5=20%, 6+=0%. Client escalation deductions are scored separately.
                              </p>
                            </Field>
                          ) : (
                            <>
                              <Field label="Accuracy formula"><Select value={config.accuracyMethod} onChange={(event) => updateDesignation(index, "accuracyMethod", event.target.value)}><option value="lead-based">Lead-based percentage</option><option value="error-tier">Error-count tiers</option></Select></Field>
                              <Field label="Senior QA appraisal error-rate formula">
                                <p className="min-h-10 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                                  0% = full points; above 0% through 2% = half; above 2% through 4% = one quarter; above 4% = 0.
                                </p>
                              </Field>
                            </>
                          )}
                          <Field label="Monthly incentive amount (₹)"><Input min="0" type="number" value={config.monthlyIncentiveAmount} onChange={(event) => updateDesignation(index, "monthlyIncentiveAmount", event.target.value)} /></Field>
                          <Field label="Minimum KPI points for incentive"><Input min="0" max="100" step="0.25" type="number" value={config.incentiveMinimumPoints} onChange={(event) => updateDesignation(index, "incentiveMinimumPoints", event.target.value)} /></Field>
                          <Field label="Minimum tenure (months; at least 3)"><Input min="3" type="number" value={config.minimumTenureMonths} onChange={(event) => updateDesignation(index, "minimumTenureMonths", event.target.value)} /></Field>
                        </div>
                        <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
                          <div className="mb-3 flex items-center justify-between gap-2">
                            <h4 className="font-semibold text-slate-900 dark:text-white">Incentive KPI points</h4>
                            <span className={`text-sm font-bold ${Math.abs(incentiveTotal - 100) < 0.01 ? "text-emerald-600" : "text-rose-600"}`}>Total {incentiveTotal.toFixed(2)} / 100</span>
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2">
                            {incentiveFields.map(([label, key]) => <Field key={key} label={`${label} incentive points`}><Input min="0" max="100" step="0.25" type="number" value={config[key]} onChange={(event) => updateDesignation(index, key, event.target.value)} /></Field>)}
                          </div>
                        </div>
                        <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">Delivery: on-time files ÷ total files × configured points. Accuracy: monthly error-tier percentage × configured points. Client escalation: base points less 5 points per minor and 10 per major escalation. QA reporting quality: met checklist items ÷ 4 × configured points. Learning levels: 100% = full points, 80% = 80%, 50% = 60%, 25% = 50%, 0% = 0. Senior QA team morale: average survey and engagement-activity percentages × configured points. Ad-hoc: individual task count ÷ highest team task count × configured points. File auditing: audited leads ÷ monthly target × configured points. Attendance: configured points when attendance is 90% or higher.</p>
                        {config.designation !== "Quality Analyst" && config.accuracyMethod === "error-tier" && (
                          <div className="mt-4 space-y-2">
                            <div className="flex items-center justify-between">
                              <p className="text-sm font-semibold">Accuracy error tiers</p>
                              <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setSettings((current) => ({
                                  ...current,
                                  designations: current.designations.map((item, currentIndex) =>
                                    currentIndex === index
                                      ? { ...item, accuracyTiers: [...item.accuracyTiers, { errors: "", percentage: "" }] }
                                      : item,
                                  ),
                                }))}
                              >
                                Add tier
                              </Button>
                            </div>
                            {config.accuracyTiers.map((tier, tierIndex) => (
                              <div key={tierIndex} className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
                                <Field label="Confirmed errors">
                                  <Input min="0" type="number" value={tier.errors} onChange={(event) => updateAccuracyTier(index, tierIndex, "errors", event.target.value)} />
                                </Field>
                                <Field label="Accuracy percentage">
                                  <Input min="0" max="100" type="number" value={tier.percentage} onChange={(event) => updateAccuracyTier(index, tierIndex, "percentage", event.target.value)} />
                                </Field>
                                <Button
                                  type="button"
                                  variant="danger"
                                  onClick={() => setSettings((current) => ({
                                    ...current,
                                    designations: current.designations.map((item, currentIndex) =>
                                      currentIndex === index
                                        ? { ...item, accuracyTiers: item.accuracyTiers.filter((_, currentTierIndex) => currentTierIndex !== tierIndex) }
                                        : item,
                                    ),
                                  }))}
                                >
                                  Remove
                                </Button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Panel>
              <Panel
                title="Dummy KPI and incentive calculation preview"
                description="Enter any sample KPI values to see the appraisal and incentive points recalculate immediately using the current settings."
              >
                <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {DUMMY_PREVIEW_FIELDS.map(([key, label, min, max, step]) => (
                    <Field key={key} label={`Dummy ${label}`}>
                      <Input
                        min={min}
                        max={max}
                        step={step}
                        type="number"
                        value={dummyInputs[key]}
                        onChange={(event) =>
                          setDummyInputs((current) => ({
                            ...current,
                            [key]: event.target.value,
                          }))
                        }
                      />
                    </Field>
                  ))}
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  {settings.designations.map((config) => {
                    const preview = getDummyKpiPreview(
                      config,
                      dummyInputs,
                      previewAmounts[config.designation],
                    );
                    return (
                      <article
                        key={config.designation}
                        className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                      >
                        <h3 className="mb-3 font-bold text-slate-900 dark:text-white">
                          {config.designation}
                        </h3>
                        <div className="mb-4 max-w-xs">
                          <Field label="Dummy monthly incentive amount (₹)">
                            <Input
                              min="0"
                              step="1"
                              type="number"
                              value={
                                previewAmounts[config.designation] ??
                                config.monthlyIncentiveAmount ??
                                0
                              }
                              onChange={(event) =>
                                setPreviewAmounts((current) => ({
                                  ...current,
                                  [config.designation]: event.target.value,
                                }))
                              }
                            />
                          </Field>
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div>
                            <h4 className="mb-2 text-sm font-semibold">Appraisal KPI</h4>
                            <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                              {Object.entries(preview.appraisalComponents).map(
                                ([label, points]) => (
                                  <div key={label} className="flex justify-between gap-3">
                                    <div>
                                      <span>{label}</span>
                                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                        {preview.appraisalFormulas[label]}
                                      </p>
                                    </div>
                                    <span className="shrink-0">{Number(points).toFixed(2)}</span>
                                  </div>
                                ),
                              )}
                              <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 font-bold text-slate-900 dark:border-slate-700 dark:text-white">
                                <span>Total</span>
                                <span>{preview.appraisalPoints.toFixed(2)} / 100</span>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {preview.appraisalTotalFormula}
                              </p>
                            </div>
                          </div>
                          <div>
                            <h4 className="mb-2 text-sm font-semibold">Incentive KPI</h4>
                            <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                              {Object.entries(preview.incentiveComponents).map(
                                ([label, points]) => (
                                  <div key={label} className="flex justify-between gap-3">
                                    <div>
                                      <span>{label}</span>
                                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                        {preview.incentiveFormulas[label]}
                                      </p>
                                    </div>
                                    <span className="shrink-0">{Number(points).toFixed(2)}</span>
                                  </div>
                                ),
                              )}
                              <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 font-bold text-slate-900 dark:border-slate-700 dark:text-white">
                                <span>Total</span>
                                <span>{preview.incentivePoints.toFixed(2)} / 100</span>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {preview.incentiveTotalFormula}
                              </p>
                            </div>
                          </div>
                        </div>
                        <div className="mt-4 rounded-lg bg-orange-50 p-3 text-sm dark:bg-orange-500/10">
                          <p>
                            <strong>Sample monthly amount:</strong>{" "}
                            ₹{preview.monthlyIncentiveAmount.toFixed(2)}
                          </p>
                          <p>
                            <strong>At 2 completed months:</strong> Not eligible
                            (minimum {preview.minimumTenureMonths} months).
                          </p>
                          <p>
                            <strong>At 3 completed months:</strong>{" "}
                            {preview.eligibleAtThreeMonths
                              ? `Eligible · sample payout ₹${preview.samplePayout.toFixed(2)}`
                              : preview.minimumTenureMonths > 3
                                ? `Not yet eligible · minimum tenure is ${preview.minimumTenureMonths} months`
                                : preview.monthlyIncentiveAmount <= 0
                                  ? "No payout · configure a monthly incentive amount"
                                  : `Not eligible · requires at least ${preview.minimumIncentivePoints} incentive points`}
                          </p>
                          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                            Payout = monthly amount × incentive points ÷ 100, provided
                            the tenure and minimum-points conditions are met.
                          </p>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </Panel>
              <Panel title="QA reporting assignments" description="Choose which RA/LGE/EME Operation users report to each Quality Analyst. Monthly feedback assignments use this mapping.">
                <div className="mb-4 flex justify-end">
                  <Button type="button" variant="secondary" onClick={addFeedbackMapping}>
                    Add QA assignment
                  </Button>
                </div>
                <div className="space-y-3">
                  {feedbackMappings.map((mapping, index) => {
                    const qaId = idOf(mapping.qaEmployeeId);
                    const resourceId = idOf(mapping.resourceEmployeeId);
                    const resource = feedbackResourceOptions.find(
                      (option) => idOf(option) === resourceId,
                    );
                    return (
                      <div
                        key={`${qaId}-${resourceId}-${index}`}
                        className="grid gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto]"
                      >
                        <Field label="QA Name">
                          <Select
                            value={qaId}
                            onChange={(event) =>
                              updateFeedbackMapping(index, "qaEmployeeId", event.target.value)
                            }
                          >
                            <option value="">Select Quality Analyst</option>
                            {qualityAnalysts.map((employee) => (
                              <option key={employee._id} value={employee._id}>
                                {personName(employee)}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <Field label="Assigned RA/LGE/EME Name">
                          <Select
                            value={resourceId}
                            onChange={(event) =>
                              updateFeedbackMapping(
                                index,
                                "resourceEmployeeId",
                                event.target.value,
                              )
                            }
                          >
                            <option value="">Select assigned resource</option>
                            {feedbackResourceOptions.map((option) => (
                              <option key={option._id} value={option._id}>
                                {personName(option)}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <Field label="Designation">
                          <Input readOnly value={resource?.designation || "—"} />
                        </Field>
                        <Field label="Employee ID">
                          <Input readOnly value={resource?.employeeCode || "—"} />
                        </Field>
                        <div className="flex items-end">
                          <Button
                            type="button"
                            variant="danger"
                            onClick={() => removeFeedbackMapping(index)}
                          >
                            Remove
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                  {!feedbackMappings.length && (
                    <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                      No QA reporting assignments are configured.
                    </p>
                  )}
                </div>
              </Panel>
              <Panel title="Monthly RA feedback KPI points" description="These settings calculate the RA feedback component of the Quality Analyst monthly appraisal KPI. New feedback trackers save a snapshot of these settings.">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Maximum feedback KPI points">
                    <Input min="0" max="100" step="0.25" type="number" value={settings.feedbackScoring.maxPoints} onChange={(event) => updateFeedbackScoring("maxPoints", event.target.value)} />
                  </Field>
                  <Field label="Required feedbacks per RA each month">
                    <Input type="number" value={settings.feedbackScoring.requiredPerResource} disabled />
                  </Field>
                  <Field label="First-half cutoff day">
                    <Input min="1" max="30" type="number" value={settings.feedbackScoring.firstHalfThroughDay} onChange={(event) => updateFeedbackScoring("firstHalfThroughDay", event.target.value)} />
                  </Field>
                  <Field label="Deduction per verified incorrect feedback">
                    <Input min="0" max="100" step="0.25" type="number" value={settings.feedbackScoring.incorrectPenalty} onChange={(event) => updateFeedbackScoring("incorrectPenalty", event.target.value)} />
                  </Field>
                </div>
                <div className="mt-5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-slate-900 dark:text-white">Points by missed-feedback count</h3>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">The final row applies to the threshold shown and all higher counts.</p>
                    </div>
                    <Button type="button" variant="secondary" onClick={addFeedbackTier}>Add tier</Button>
                  </div>
                  {settings.feedbackScoring.missedFeedbackTiers.map((tier, index) => (
                    <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
                      <Field label="Maximum missed feedbacks">
                        <Input
                          min="0"
                          type="number"
                          disabled={tier.maxMissed == null}
                          placeholder={tier.maxMissed == null ? "Unlimited" : ""}
                          value={tier.maxMissed ?? ""}
                          onChange={(event) => updateFeedbackTier(index, "maxMissed", event.target.value)}
                        />
                      </Field>
                      <Field label="Points awarded">
                        <Input min="0" max={settings.feedbackScoring.maxPoints} step="0.25" type="number" value={tier.points} onChange={(event) => updateFeedbackTier(index, "points", event.target.value)} />
                      </Field>
                      <Button type="button" variant="danger" disabled={tier.maxMissed == null} onClick={() => removeFeedbackTier(index)}>Remove</Button>
                    </div>
                  ))}
                </div>
              </Panel>
              <Panel title="Shift-based TAT rules" description={`Analyst TAT and Senior QA cross-check windows count only ${formatShiftTime(settings.shiftStartTime)}–${formatShiftTime(settings.shiftEndTime)} Asia/Kolkata shift hours, every calendar day. Lead Generation analyst TAT is entered when assigning the file. Existing assignments keep the shift schedule they were created with.`}>
                <div className="mb-4 grid gap-3 sm:grid-cols-2">
                  <Field label="Shift starts (Asia/Kolkata)">
                    <Input
                      required
                      type="time"
                      value={settings.shiftStartTime}
                      onChange={(event) => setSettings({ ...settings, shiftStartTime: event.target.value })}
                    />
                  </Field>
                  <Field label="Shift ends (Asia/Kolkata)">
                    <Input
                      required
                      type="time"
                      value={settings.shiftEndTime}
                      onChange={(event) => setSettings({ ...settings, shiftEndTime: event.target.value })}
                    />
                  </Field>
                </div>
                <div className="mb-4 flex justify-end"><Button type="button" variant="secondary" onClick={addTATRule}>Add TAT rule</Button></div>
                <div className="space-y-3">
                  {settings.tatRules.map((rule, index) => <div key={`${rule.campaignType}-${rule.campaignKind || "all"}-${index}`} className="grid gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800 sm:grid-cols-2 lg:grid-cols-7">
                    <Field label="Campaign type"><Select value={rule.campaignType} onChange={(event) => { updateTATRule(index, "campaignType", event.target.value); updateTATRule(index, "campaignKind", ""); }}>{QUALITY_CAMPAIGN_TYPES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></Field>
                    <Field label="Work type"><Select value={rule.campaignKind || ""} onChange={(event) => updateTATRule(index, "campaignKind", event.target.value)}><option value="">All work types</option>{getQualityCampaignWorkTypes(rule.campaignType).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></Field>
                    <Field label="Minimum leads"><Input min="1" type="number" value={rule.minLeads} onChange={(event) => updateTATRule(index, "minLeads", event.target.value)} /></Field>
                    <Field label="Maximum leads (blank = unlimited)"><Input min={rule.minLeads} type="number" value={rule.maxLeads ?? ""} onChange={(event) => updateTATRule(index, "maxLeads", event.target.value)} /></Field>
                    <Field label="Analyst TAT hours"><Input min="0.25" step="0.25" type="number" placeholder={rule.campaignType === "lead-generation" ? "Manual at assignment" : ""} value={rule.hours ?? ""} onChange={(event) => updateTATRule(index, "hours", event.target.value)} /></Field>
                    <Field label="Senior QA cross-check hours"><Input min="0" step="0.25" type="number" value={rule.crossCheckHours ?? ""} onChange={(event) => updateTATRule(index, "crossCheckHours", event.target.value)} /></Field>
                    <div className="flex items-end"><Button type="button" variant="danger" onClick={() => removeTATRule(index)}>Remove</Button></div>
                  </div>)}
                </div>
                <div className="mt-4 max-w-xs"><Field label="Manager review below 50 leads (minutes)"><Input min="0" type="number" value={settings.managerReviewMinutesUnder50} onChange={(event) => setSettings({ ...settings, managerReviewMinutesUnder50: Number(event.target.value) })} /></Field></div>
              </Panel>
              <div className="flex justify-end"><Button disabled={busy}><Settings size={16} /> Save Quality settings</Button></div>
            </form>
  );
}

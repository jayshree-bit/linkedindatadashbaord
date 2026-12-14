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
  } = workspace;

  return (
    <form onSubmit={saveSettings} className="space-y-5">
              <Panel title="KPI points and incentive configuration" description="Each designation's KPI weights must total exactly 100 points. Finalized scores retain their saved settings.">
                <div className="grid gap-5 lg:grid-cols-2">
                  {settings.designations.map((config, index) => {
                    const total = ["deliveryPoints", "accuracyPoints", "escalationPoints", "adHocPoints", "auditPoints", "attendancePoints"].reduce((sum, field) => sum + Number(config[field] || 0), 0);
                    return (
                      <div key={config.designation} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-slate-900 dark:text-white">{config.designation}</h3><span className={`text-sm font-bold ${Math.abs(total - 100) < 0.01 ? "text-emerald-600" : "text-rose-600"}`}>Total {total.toFixed(2)} / 100</span></div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          {[["Delivery", "deliveryPoints"], ["Accuracy", "accuracyPoints"], ["Escalations", "escalationPoints"], ["Ad-hoc tasks", "adHocPoints"], ["File auditing", "auditPoints"], ["Attendance", "attendancePoints"]].map(([label, key]) => <Field key={key} label={`${label} points`}><Input min="0" max="100" step="0.25" type="number" value={config[key]} onChange={(event) => updateDesignation(index, key, event.target.value)} /></Field>)}
                          <Field label="Monthly audited-lead target"><Input min="0" type="number" value={config.monthlyAuditTarget} onChange={(event) => updateDesignation(index, "monthlyAuditTarget", event.target.value)} /></Field>
                          <Field label="Accuracy formula"><Select value={config.accuracyMethod} onChange={(event) => updateDesignation(index, "accuracyMethod", event.target.value)}><option value="lead-based">Lead-based percentage</option><option value="error-tier">Error-count tiers</option></Select></Field>
                          <Field label="Monthly incentive amount (₹)"><Input min="0" type="number" value={config.monthlyIncentiveAmount} onChange={(event) => updateDesignation(index, "monthlyIncentiveAmount", event.target.value)} /></Field>
                          <Field label="Minimum KPI points for incentive"><Input min="0" max="100" step="0.25" type="number" value={config.incentiveMinimumPoints} onChange={(event) => updateDesignation(index, "incentiveMinimumPoints", event.target.value)} /></Field>
                          <Field label="Minimum tenure (months)"><Input min="0" type="number" value={config.minimumTenureMonths} onChange={(event) => updateDesignation(index, "minimumTenureMonths", event.target.value)} /></Field>
                        </div>
                        <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">Lead-based accuracy: (audited leads − confirmed errors) ÷ audited leads × accuracy points. Escalations: max(0, points − 3 × confirmed escalations). Incentive amount is prorated by KPI points after eligibility.</p>
                        {config.accuracyMethod === "error-tier" && (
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
              <Panel title="Monthly RA feedback KPI points" description="This standalone score is shown separately from the existing 100-point KPI and incentive calculation. New feedback trackers save a snapshot of these settings.">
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
              <Panel title="Shift-based TAT rules" description={`TAT counts only ${formatShiftTime(settings.shiftStartTime)}–${formatShiftTime(settings.shiftEndTime)} Asia/Kolkata shift hours, every calendar day. Existing assignments keep the shift schedule they were created with.`}>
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
                  {settings.tatRules.map((rule, index) => <div key={`${rule.campaignType}-${index}`} className="grid gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800 sm:grid-cols-2 lg:grid-cols-6">
                    <Field label="Campaign type"><Select value={rule.campaignType} onChange={(event) => updateTATRule(index, "campaignType", event.target.value)}><option value="database">Database</option><option value="day-to-day">Day-to-day</option></Select></Field>
                    <Field label="Minimum leads"><Input min="1" type="number" value={rule.minLeads} onChange={(event) => updateTATRule(index, "minLeads", event.target.value)} /></Field>
                    <Field label="Maximum leads (blank = unlimited)"><Input min={rule.minLeads} type="number" value={rule.maxLeads ?? ""} onChange={(event) => updateTATRule(index, "maxLeads", event.target.value)} /></Field>
                    <Field label="TAT hours"><Input min="0.25" step="0.25" type="number" value={rule.hours} onChange={(event) => updateTATRule(index, "hours", event.target.value)} /></Field>
                    <Field label="Cross-check hours"><Input min="0" step="0.25" type="number" value={rule.crossCheckHours ?? ""} onChange={(event) => updateTATRule(index, "crossCheckHours", event.target.value)} /></Field>
                    <div className="flex items-end"><Button type="button" variant="danger" onClick={() => removeTATRule(index)}>Remove</Button></div>
                  </div>)}
                </div>
                <div className="mt-4 max-w-xs"><Field label="Manager review below 50 leads (minutes)"><Input min="0" type="number" value={settings.managerReviewMinutesUnder50} onChange={(event) => setSettings({ ...settings, managerReviewMinutesUnder50: Number(event.target.value) })} /></Field></div>
              </Panel>
              <div className="flex justify-end"><Button disabled={busy}><Settings size={16} /> Save Quality settings</Button></div>
            </form>
  );
}

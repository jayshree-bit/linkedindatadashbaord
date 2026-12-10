import { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { can } from "../features/authSlice";
import { useConfirm } from "../components/Feedbackprovider";
import {
  getProductivityPointSettings,
  previewProductivityPointSettings,
  saveProductivityPointSettings,
} from "../services/productivityService";

const cardClass =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900";
const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
const metricDefaults = {
  monthlyTarget: "1000",
  cdqaCount: "800",
  emailPromotionTarget: "2500",
  emailPromotionCount: "2000",
  qualityPercentage: "90",
  attendancePercentage: "95",
  managerPoints: "2",
  learningPoints: "0",
  supervisionPoints: "8",
  deliveryKpiPoints: "4",
  adhocTaskPoints: "5",
  deliveryIncentivePoints: "6",
};

const getTotal = (points = {}) =>
  Math.round(
    (Object.values(points).reduce((total, point) => total + Number(point || 0), 0) +
      Number.EPSILON) *
      100,
  ) / 100;

const formatPoints = (value) => Number(value || 0).toFixed(2);

const getQualityPercentageFormula = (designation) => {
  if (
    ["Research Analyst", "Senior Research Analyst", "Lead Generation Executive"].includes(
      designation,
    )
  ) {
    return "Quality % = max(0, Math.round(Overall CDQA) − CDQA disqualified − Math.round(CD disqualified ÷ 2.5)) ÷ Math.round(Overall CDQA) × 100. If Overall CDQA is 0, the result is 0 when any disqualified leads exist; otherwise it is unavailable.";
  }
  if (designation === "Subject Matter Expert (SME)") {
    return "Quality % = max(0, Overall CDQA − CDQA disqualified − CD disqualified ÷ 2.5) ÷ Overall CDQA × 100. If Overall CDQA is 0, the result is unavailable.";
  }
  return "Quality % = CDQA qualified ÷ (CDQA qualified + CDQA disqualified + CD disqualified ÷ 2.5 + incorrect/invalid ABM nurture domains ÷ 4) × 100. If the denominator is 0, the result is unavailable.";
};

const getCalculationFormula = (section, category, weight, designation) => {
  const weightedPercent = (metric) =>
    `min(${metric}%, 100%) × ${weight} ÷ 100`;
  if (section === "KPI") {
    const formulas = {
      productivity: weightedPercent("Overall CDQA ÷ monthly target × 100"),
      dataPromotion: weightedPercent(
        "Email Promotions achieved ÷ Email Promotion target × 100",
      ),
      quality: weightedPercent("calculated Quality percentage"),
      attendance: `${weight} when attendance is eligible; otherwise 0`,
      learning: `min(learning points earned, ${weight})`,
      manager: `min(manager points earned, ${weight})`,
      supervision: `min(supervision points, 10) ÷ 10 × ${weight}`,
      delivery: `min(delivery KPI points, 6) ÷ 6 × ${weight}`,
      adhoc: `min(ad-hoc task points, 8) ÷ 8 × ${weight}`,
    };
    if (category === "attendance") {
      return designation === "Research Analyst" ||
        designation === "Senior Research Analyst" ||
        designation === "Lead Generation Executive" ||
        designation === "Email Marketing Executive"
        ? `${weight} when attendance is at least 90%; otherwise 0`
        : designation === "Subject Matter Expert (SME)"
          ? `${weight} when attendance is at least 90% and an attendance point is eligible; otherwise 0`
          : `${weight} when attendance points are greater than 0; otherwise 0`;
    }
    return formulas[category] || `Earned ${category} points, capped at ${weight}`;
  }

  const formulas = {
    productivity: weightedPercent("Productivity percentage"),
    dataPromotion: weightedPercent("Email Promotion percentage"),
    quality: weightedPercent("calculated Quality percentage"),
    attendance:
      `${weight} when attendance is at least 90%; otherwise 0`,
    supervision: weightedPercent("Supervision percentage"),
    delivery: `min(delivery incentive points ÷ 8, 100%) × ${weight}`,
  };
  return formulas[category] || `Earned ${category} points, capped at ${weight}`;
};

function PointAllocation({ title, categories, points, onChange }) {
  const total = getTotal(points);
  const valid = Math.abs(total - 100) <= 0.005;

  return (
    <section className={`${cardClass} min-w-0 overflow-hidden`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <h2 className="min-w-0 text-base font-bold text-slate-900 dark:text-white">
          {title}
        </h2>
        <span
          className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${
            valid
              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
              : "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
          }`}
        >
          Total {formatPoints(total)} / 100
        </span>
      </div>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {categories.map((category) => (
          <label
            key={category.key}
            className="block min-w-0 space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300"
          >
            <span className="block break-words">{category.label}</span>
            <div className="flex min-w-0">
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={points[category.key] ?? ""}
                onChange={(event) =>
                  onChange(category.key, event.target.value)
                }
                className={`${inputClass} min-w-0 flex-1 rounded-r-none`}
              />
              <span className="inline-flex shrink-0 items-center rounded-r-lg border border-l-0 border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                points
              </span>
            </div>
          </label>
        ))}
      </div>
    </section>
  );
}

export default function ProductivityPointSettings() {
  const { user } = useSelector((state) => state.auth);
  const confirm = useConfirm();
  const canEdit =
    can(user, "productivity", "edit") ||
    can(user, "productivity", "team");
  const [settings, setSettings] = useState([]);
  const [designation, setDesignation] = useState("");
  const [metrics, setMetrics] = useState(metricDefaults);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!canEdit) {
      setLoading(false);
      return undefined;
    }
    let active = true;
    getProductivityPointSettings()
      .then((result) => {
        if (!active) return;
        const rows = result.settings || [];
        setSettings(rows);
        setDesignation((current) => current || rows[0]?.designation || "");
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError.response?.data?.message || requestError.message,
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [canEdit]);

  const setting = useMemo(
    () => settings.find((item) => item.designation === designation) || null,
    [designation, settings],
  );
  const kpiTotal = getTotal(setting?.kpiPoints);
  const incentiveTotal = getTotal(setting?.incentivePoints);
  const allocationsValid =
    Math.abs(kpiTotal - 100) <= 0.005 &&
    Math.abs(incentiveTotal - 100) <= 0.005;

  const updateAllocation = (section, key, value) => {
    const numericValue = value === "" ? 0 : Number(value);
    setSettings((current) =>
      current.map((item) =>
        item.designation === designation
          ? {
              ...item,
              [section]: {
                ...item[section],
                [key]: value === "" ? "" : numericValue,
              },
            }
          : item,
      ),
    );
    if (section === "kpiPoints" && ["manager", "learning"].includes(key)) {
      setMetrics((current) => ({
        ...current,
        [`${key}Points`]: String(
          Math.min(Number(current[`${key}Points`] || 0), numericValue),
        ),
      }));
    }
    setPreview(null);
    setError("");
    setNotice("");
  };

  const updateMetric = (key, value) => {
    setMetrics((current) => ({ ...current, [key]: value }));
    setPreview(null);
    setError("");
  };

  const submitSettings = async () => {
    if (!setting || !allocationsValid) return;
    const confirmed = await confirm({
      title: "Save point setting changes?",
      message:
        `Saving these ${designation} allocations will change KPI and Incentive calculations for new and unfinalized employee scores across the project. Finalized monthly scores keep their saved point-setting snapshot. Do you want to continue?`,
      confirmLabel: "Save settings",
      variant: "primary",
    });
    if (!confirmed) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await saveProductivityPointSettings({
        designation,
        kpiPoints: setting.kpiPoints,
        incentivePoints: setting.incentivePoints,
      });
      setSettings((current) =>
        current.map((item) =>
          item.designation === designation ? result.setting : item,
        ),
      );
      setNotice("Point allocations saved. New and unfinalized scores will use these settings.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const runPreview = async () => {
    if (!setting || !allocationsValid) return;
    setPreviewing(true);
    setError("");
    setNotice("");
    try {
      const result = await previewProductivityPointSettings({
        designation,
        kpiPoints: setting.kpiPoints,
        incentivePoints: setting.incentivePoints,
        metrics: Object.fromEntries(
          metricFields.map(({ key }) => [
            key,
            metrics[key] === "" ? 0 : Number(metrics[key]),
          ]),
        ),
      });
      setPreview(result);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
      setPreview(null);
    } finally {
      setPreviewing(false);
    }
  };

  const kpiKeys = new Set(
    (setting?.kpiCategories || []).map((category) => category.key),
  );
  const incentiveKeys = new Set(
    (setting?.incentiveCategories || []).map((category) => category.key),
  );
  const metricFields = [
    { key: "monthlyTarget", label: "Monthly productivity target" },
    { key: "cdqaCount", label: "Achieved CDQA / productivity" },
    ...(kpiKeys.has("dataPromotion") || incentiveKeys.has("dataPromotion")
      ? [
          { key: "emailPromotionTarget", label: "Email Promotion target" },
          { key: "emailPromotionCount", label: "Email Promotions achieved" },
        ]
      : []),
    { key: "qualityPercentage", label: "Quality percentage", max: 100 },
    { key: "attendancePercentage", label: "Attendance percentage", max: 100 },
    ...(kpiKeys.has("manager")
      ? [
          {
            key: "managerPoints",
            label: "Manager points earned",
            max: setting?.kpiPoints.manager,
          },
        ]
      : []),
    ...(kpiKeys.has("learning")
      ? [
          {
            key: "learningPoints",
            label: "Learning points earned",
            max: setting?.kpiPoints.learning,
          },
        ]
      : []),
    ...(kpiKeys.has("supervision") || incentiveKeys.has("supervision")
      ? [{ key: "supervisionPoints", label: "Supervision points (0-10)", max: 10 }]
      : []),
    ...(kpiKeys.has("delivery")
      ? [{ key: "deliveryKpiPoints", label: "Delivery KPI points (0-6)", max: 6 }]
      : []),
    ...(kpiKeys.has("adhoc")
      ? [{ key: "adhocTaskPoints", label: "Ad-hoc task points (0-8)", max: 8 }]
      : []),
    ...(incentiveKeys.has("delivery")
      ? [
          {
            key: "deliveryIncentivePoints",
            label: "Delivery incentive points (0-8)",
            max: 8,
          },
        ]
      : []),
  ];

  if (!canEdit) {
    return (
      <main className="p-6">
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Productivity edit permission is required to manage point settings.
        </div>
      </main>
    );
  }

  return (
    <main className="space-y-5 p-3 sm:p-5">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
            Productivity settings
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            KPI &amp; Incentive point allocations
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-500 dark:text-slate-400">
            Configure category weights for each designation. KPI and Incentive
            allocations must each total 100 points. Finalized monthly scores
            retain their original settings.
          </p>
        </div>
        {setting && (
          <select
            aria-label="Designation"
            value={designation}
            onChange={(event) => {
              setDesignation(event.target.value);
              setPreview(null);
              setError("");
              setNotice("");
            }}
            className={`${inputClass} sm:max-w-sm`}
          >
            {settings.map((item) => (
              <option key={item.designation} value={item.designation}>
                {item.designation}
              </option>
            ))}
          </select>
        )}
      </header>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Loading point settings...</p>
      ) : setting ? (
        <>
          <div className="grid gap-4 xl:grid-cols-2">
            <PointAllocation
              title="KPI points"
              categories={setting.kpiCategories}
              points={setting.kpiPoints}
              onChange={(key, value) =>
                updateAllocation("kpiPoints", key, value)
              }
            />
            <PointAllocation
              title="Incentive points"
              categories={setting.incentiveCategories}
              points={setting.incentivePoints}
              onChange={(key, value) =>
                updateAllocation("incentivePoints", key, value)
              }
            />
          </div>

          <section className={cardClass}>
            <div className="mb-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Calculation formulas · {designation}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Formula values use the allocation currently shown above.
              </p>
            </div>
            <article className="mb-4 rounded-xl border border-indigo-100 bg-indigo-50/70 p-4 dark:border-indigo-900/60 dark:bg-indigo-950/20">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Monthly Overall CDQA
              </h3>
              <dl className="mt-3 grid gap-3 text-xs leading-5 text-slate-600 dark:text-slate-300 sm:grid-cols-2">
                <div>
                  <dt className="font-semibold">Converted components</dt>
                  <dd>
                    CDQA converted = CDQA conversions; CD converted = CD
                    conversions ÷ 2.5; ABM converted = ABM conversions ÷ 10.
                    Conversion components are rounded to 2 decimal places.
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold">Overall CDQA</dt>
                  <dd>
                    round(CDQA converted + CD converted + ABM converted +
                    adjustment count, 2). Productivity % = Overall CDQA ÷
                    monthly target × 100; KPI productivity points cap the
                    percentage at 100%.
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="font-semibold">Quality percentage · {designation}</dt>
                  <dd>{getQualityPercentageFormula(designation)}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="font-semibold">
                    Quality KPI / Incentive points
                  </dt>
                  <dd>
                    min(Quality percentage, 100%) × this section&apos;s Quality
                    allocation ÷ 100. The KPI and Incentive allocations may
                    differ.
                  </dd>
                </div>
              </dl>
            </article>
            <div className="grid gap-4 lg:grid-cols-2">
              {[
                {
                  title: "KPI formula",
                  categories: setting.kpiCategories,
                  points: setting.kpiPoints,
                },
                {
                  title: "Incentive formula",
                  categories: setting.incentiveCategories,
                  points: setting.incentivePoints,
                },
              ].map((section) => (
                <article
                  key={section.title}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60"
                >
                  <h3 className="mb-3 text-sm font-bold text-slate-800 dark:text-slate-100">
                    {section.title}
                  </h3>
                  <dl className="space-y-3">
                    {section.categories.map((category) => (
                      <div key={category.key}>
                        <dt className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                          {category.label} · {section.points[category.key]} points
                        </dt>
                        <dd className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">
                          {getCalculationFormula(
                            section.title.startsWith("KPI") ? "KPI" : "Incentive",
                            category.key,
                            section.points[category.key],
                            designation,
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </article>
              ))}
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {setting.customized
                ? `Custom allocations${setting.updatedAt ? ` · updated ${new Date(setting.updatedAt).toLocaleString()}` : ""}`
                : "Using default allocations"}
            </p>
            <button
              type="button"
              onClick={submitSettings}
              disabled={saving || !allocationsValid}
              className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save point settings"}
            </button>
          </div>

          <section className={cardClass}>
            <div className="mb-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Test calculation
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Enter sample monthly metrics to preview both calculations.
                Previewing does not save settings or change employee scores.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {metricFields.map((field) => (
                <label
                  key={field.key}
                  className="space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  <span>{field.label}</span>
                  <input
                    type="number"
                    min="0"
                    max={field.max}
                    step="0.01"
                    value={metrics[field.key]}
                    onChange={(event) =>
                      updateMetric(field.key, event.target.value)
                    }
                    className={inputClass}
                  />
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={runPreview}
              disabled={previewing || !allocationsValid}
              className="mt-4 rounded-lg border border-indigo-200 px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
            >
              {previewing ? "Calculating..." : "Preview calculation"}
            </button>
            {preview && (
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                {[
                  ["KPI", preview.kpi],
                  ["Incentive", preview.incentive],
                ].map(([label, result]) => (
                  <article
                    key={label}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-bold text-slate-900 dark:text-white">
                        {label} result
                      </h3>
                      <span className="text-lg font-extrabold text-indigo-700 dark:text-indigo-300">
                        {formatPoints(result.totalPoints)} / 100
                      </span>
                    </div>
                    <dl className="mt-3 space-y-2">
                      {Object.entries(result.breakdown).map(([key, points]) => (
                        <div
                          key={key}
                          className="flex justify-between gap-3 text-sm"
                        >
                          <dt className="capitalize text-slate-500 dark:text-slate-400">
                            {setting[
                              label === "KPI"
                                ? "kpiCategories"
                                : "incentiveCategories"
                            ].find((category) => category.key === key)?.label ||
                              key}
                          </dt>
                          <dd className="font-semibold text-slate-800 dark:text-slate-100">
                            {formatPoints(points)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      ) : (
        <p className="text-sm text-slate-500">No designation settings are available.</p>
      )}
    </main>
  );
}

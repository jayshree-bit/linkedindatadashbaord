import Abm from "../models/Abm.js";
import Cd from "../models/Cd.js";
import Cdqa from "../models/Cdqa.js";
import { getUtcCalendarMonthRange } from "../utils/recordUpdates.js";
import {
  calculateResearchQualityPercentage,
  isResearchKpiDesignation,
} from "../utils/researchKpi.js";
import {
  calculateSmeQualityPercentage,
  isSmeDesignation,
} from "../utils/smeKpi.js";

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const normalized = (field) => ({
  $toLower: {
    $trim: { input: { $ifNull: [`$${field}`, ""] } },
  },
});
const statusIsDisqualified = {
  $or: [
    {
      $in: [
        "$normalizedStatus",
        ["disqualified", "dq", "bounced", "bounced back", "bounce back"],
      ],
    },
    {
      $regexMatch: {
        input: "$normalizedReason",
        regex: "bounce|disqual",
      },
    },
    {
      $regexMatch: {
        input: "$normalizedEbbStatus",
        regex: "bounce|disqual",
      },
    },
  ],
};
const dispositionIsIncorrect = {
  $regexMatch: {
    input: "$normalizedDisposition",
    regex: "incorrect|disqual|bounce|invalid|bad domain",
  },
};

const getIdentityFilters = (users) => {
  const userIds = users.map((user) => user._id);
  const employeeCodes = [
    ...new Set(
      users
        .map((user) => String(user.employeeCode || "").trim())
        .filter(Boolean),
    ),
  ];
  return [
    { uploadedBy: { $in: userIds } },
    ...(employeeCodes.length
      ? [
          {
            employeeCode: {
              $in: employeeCodes.map(
                (code) => new RegExp(`^${escapeRegex(code)}$`, "i"),
              ),
            },
          },
        ]
      : []),
  ];
};

const getMonthlyRows = async (Model, users, range, category) => {
  if (!users.length) return [];
  const sharedFields = {
    employeeCode: {
      $toUpper: {
        $trim: { input: { $ifNull: ["$employeeCode", ""] } },
      },
    },
    uploadedBy: 1,
  };
  const project =
    category === "abm"
      ? {
          ...sharedFields,
          normalizedDisposition: normalized("disposition"),
        }
      : {
          ...sharedFields,
          normalizedStatus: normalized("status"),
          normalizedReason: normalized("primaryReason"),
          normalizedEbbStatus: normalized("ebbStatus"),
        };
  const scoredField =
    category === "abm" ? dispositionIsIncorrect : statusIsDisqualified;

  return Model.aggregate([
    {
      $match: {
        date: { $gte: range.start, $lt: range.end },
        $or: getIdentityFilters(users),
      },
    },
    { $project: project },
    {
      $group: {
        _id: { employeeCode: "$employeeCode", uploadedBy: "$uploadedBy" },
        qualified: {
          $sum:
            category === "cdqa"
              ? {
                  $cond: [
                    {
                      $and: [
                        { $eq: ["$normalizedStatus", "qualified"] },
                        { $not: [statusIsDisqualified] },
                      ],
                    },
                    1,
                    0,
                  ],
                }
              : 0,
        },
        disqualified: {
          $sum: { $cond: [scoredField, 1, 0] },
        },
      },
    },
  ]);
};

const calculateExistingQualityPercentage = ({
  cdqaQualified = 0,
  cdqaDisqualified = 0,
  cdDisqualified = 0,
  incorrectNurtureDomains = 0,
}) => {
  const qualified = Math.max(0, Number(cdqaQualified) || 0);
  const scoredLeads =
    qualified +
    Math.max(0, Number(cdqaDisqualified) || 0) +
    Math.max(0, Number(cdDisqualified) || 0) / 2.5 +
    Math.max(0, Number(incorrectNurtureDomains) || 0) / 4;
  return scoredLeads > 0 ? (qualified / scoredLeads) * 100 : null;
};

export const getMonthlyQualityPercentages = async (
  users,
  month,
  year,
  reportsByEmployeeId = new Map(),
) => {
  const scopedUsers = users;
  const metrics = new Map(
    scopedUsers.map((user) => [
      String(user._id),
      {
        overallCDQA:
          Number(reportsByEmployeeId.get(String(user._id))?.overallCDQA) || 0,
        cdqaQualified: 0,
        cdqaDisqualified: 0,
        cdDisqualified: 0,
        cdDisqualifiedConverted: 0,
        incorrectNurtureDomains: 0,
      },
    ]),
  );
  if (!scopedUsers.length) return new Map();

  const range = getUtcCalendarMonthRange(year, month);
  const [cdqaRows, cdRows, abmRows] = await Promise.all([
    getMonthlyRows(Cdqa, scopedUsers, range, "cdqa"),
    getMonthlyRows(Cd, scopedUsers, range, "cd"),
    getMonthlyRows(Abm, scopedUsers, range, "abm"),
  ]);
  const userById = new Map(
    scopedUsers.map((user) => [String(user._id), user]),
  );
  const usersByCode = new Map();
  for (const user of scopedUsers) {
    const code = String(user.employeeCode || "").trim().toUpperCase();
    if (!code) continue;
    const matchingUsers = usersByCode.get(code) || [];
    matchingUsers.push(user);
    usersByCode.set(code, matchingUsers);
  }

  const addRows = (rows, key, qualifiedKey = null) => {
    for (const row of rows) {
      const code = String(row._id.employeeCode || "").trim().toUpperCase();
      const codeMatches = usersByCode.get(code) || [];
      const user =
        userById.get(String(row._id.uploadedBy)) ||
        (codeMatches.length === 1 ? codeMatches[0] : null);
      if (!user) continue;
      const totals = metrics.get(String(user._id));
      totals[key] += Number(row.disqualified) || 0;
      if (qualifiedKey) {
        totals[qualifiedKey] += Number(row.qualified) || 0;
      }
    }
  };

  addRows(cdqaRows, "cdqaDisqualified", "cdqaQualified");
  addRows(cdRows, "cdDisqualified");
  addRows(abmRows, "incorrectNurtureDomains");

  return new Map(
    [...metrics].map(([employeeId, totals]) => {
      totals.cdDisqualifiedConverted = Math.round(totals.cdDisqualified / 2.5);
      return [
        employeeId,
        isSmeDesignation(userById.get(employeeId)?.designation)
          ? calculateSmeQualityPercentage(totals)
          : isResearchKpiDesignation(userById.get(employeeId)?.designation)
            ? calculateResearchQualityPercentage(totals)
            : calculateExistingQualityPercentage(totals),
      ];
    }),
  );
};

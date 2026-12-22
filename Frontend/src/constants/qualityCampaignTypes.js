export const QUALITY_CAMPAIGN_TYPES = [
  { value: "database", label: "Database" },
  { value: "day-to-day", label: "Day-to-day" },
  { value: "lead-generation", label: "Lead Generation" },
];

const WORK_TYPES_BY_CAMPAIGN_TYPE = {
  database: [
    { value: "CD", label: "CD" },
    { value: "CDQA", label: "CDQA" },
    { value: "Calling File", label: "Calling File" },
  ],
  "day-to-day": [
    { value: "CD", label: "CD" },
    { value: "CDQA", label: "CDQA" },
    { value: "Calling File", label: "Calling File" },
    { value: "Webinar", label: "Webinar" },
  ],
  "lead-generation": [
    { value: "Whitepaper", label: "Whitepaper" },
    { value: "MQL", label: "MQL" },
    { value: "HQL", label: "HQL" },
    { value: "SQL/BANT", label: "SQL/BANT" },
  ],
};

export const getQualityCampaignWorkTypes = (campaignType) =>
  WORK_TYPES_BY_CAMPAIGN_TYPE[campaignType] || [];

export const QUALITY_CAMPAIGN_WORK_TYPE_OPTIONS = [
  ...new Map(
    Object.values(WORK_TYPES_BY_CAMPAIGN_TYPE)
      .flat()
      .map((option) => [option.value, option]),
  ).values(),
];

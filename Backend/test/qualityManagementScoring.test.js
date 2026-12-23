import assert from "node:assert/strict";
import test from "node:test";
import {
  findQualityTATRule,
  isManagerRpfCurrent,
  isRectificationCampaignNameMatch,
} from "../src/utils/qualityManagementScoring.js";

test("prefers an exact work-type TAT rule over a generic campaign rule", () => {
  const genericRule = {
    campaignType: "day-to-day",
    minLeads: 1,
    maxLeads: 100,
    crossCheckHours: 1,
  };
  const webinarRule = {
    campaignType: "day-to-day",
    campaignKind: "Webinar",
    minLeads: 1,
    maxLeads: 100,
    crossCheckHours: 0.5,
  };

  assert.equal(
    findQualityTATRule(
      [genericRule, webinarRule],
      "day-to-day",
      100,
      "Webinar",
    ),
    webinarRule,
  );
  assert.equal(
    findQualityTATRule(
      [genericRule, webinarRule],
      "day-to-day",
      100,
      "CDQA",
    ),
    genericRule,
  );
});

test("matches the inclusive lead-count range and excludes other campaign types", () => {
  const rule = {
    campaignType: "lead-generation",
    campaignKind: "Whitepaper",
    minLeads: 1,
    maxLeads: 30,
    crossCheckHours: 0.5,
  };

  assert.equal(findQualityTATRule([rule], "lead-generation", 1, "Whitepaper"), rule);
  assert.equal(findQualityTATRule([rule], "lead-generation", 30, "Whitepaper"), rule);
  assert.equal(findQualityTATRule([rule], "lead-generation", 31, "Whitepaper"), undefined);
  assert.equal(findQualityTATRule([rule], "database", 30, "Whitepaper"), undefined);
});

test("requires Manager RPF to be uploaded after the latest QA comments", () => {
  const latestQaComment = { uploadedAt: "2026-12-22T00:00:00.000Z" };

  assert.equal(
    isManagerRpfCurrent(latestQaComment, {
      fileType: "manager-rpf",
      uploadedAt: "2026-12-22T00:01:00.000Z",
    }),
    true,
  );
  assert.equal(
    isManagerRpfCurrent(latestQaComment, {
      fileType: "manager-rpf",
      uploadedAt: "2026-12-21T23:59:00.000Z",
    }),
    false,
  );
  assert.equal(
    isManagerRpfCurrent(latestQaComment, {
      fileType: "senior-rpf",
      uploadedAt: "2026-12-22T00:01:00.000Z",
    }),
    false,
  );
});

test("matches rectification campaign names with extra prefixes and punctuation", () => {
  assert.equal(
    isRectificationCampaignNameMatch(
      "Temenos_AWS_MQL2_Touch_Q4",
      "Merit Mile Temenos AWS MQ-L2 Touch Q4'26",
    ),
    true,
  );
  assert.equal(
    isRectificationCampaignNameMatch(
      "Temenos_AWS_MQL2_Touch_Q4",
      "A completely different campaign",
    ),
    false,
  );
});

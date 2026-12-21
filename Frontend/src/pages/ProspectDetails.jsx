
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  BriefcaseBusiness,
  Building2,
  Mail,
  MapPin,
  Phone,
  UserRound,
  Globe2,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { getProspectDetailsApi } from "../services/dataService";

const cardClass =
  "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900";

const valueOf = (value) => {
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    value === "-"
  ) {
    return null;
  }

  if (Array.isArray(value)) {
    return value.length ? value.join(", ") : null;
  }

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
};

const externalUrl = (value) => {
  const text = valueOf(value);
  if (!text) return null;

  return /^https?:\/\//i.test(text)
    ? text
    : `https://${text}`;
};

const formatDate = (value, includeTime = false) => {
  if (!value || value === "-") return null;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return includeTime
    ? date.toLocaleString()
    : date.toLocaleDateString();
};

// Handles both 5-part and 8-part LinkedIn tenure formats.
const parseProspectTenure = (tenure) => {
  if (!tenure || tenure === "-") return [];

  const parts = tenure
    .split("·")
    .map((item) => item.trim())
    .filter(Boolean);

  if (parts.length === 8) {
    return [
      ["Job title", parts[0]],
      ["Company", parts[1]],
      ["Employment type", parts[2]],
      ["Start date", parts[3]],
      ["End date", parts[4]],
      ["Duration", parts[5]],
      ["Location", parts[6]],
      ["Work mode", parts[7]],
    ];
  }

  if (parts.length === 5) {
    return [
      ["Job title", parts[0]],
      ["Company", parts[1]],
      ["Start date", parts[2]],
      ["End date", parts[3]],
      ["Duration", parts[4]],
    ];
  }

  // Avoid assigning incorrect labels to unknown formats.
  return parts.map((value, index) => [
    `Tenure detail ${index + 1}`,
    value,
  ]);
};

function DetailsCard({ title, icon: Icon, children }) {
  return (
    <section className={`${cardClass} p-5 sm:p-6`}>
      <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
        <Icon className="h-4 w-4 text-orange-600 dark:text-orange-400" />
        {title}
      </h2>

      <div className="mt-4">{children}</div>
    </section>
  );
}

function DetailList({ items }) {
  const availableItems = items.filter(
    ([, value]) => valueOf(value) !== null,
  );

  if (!availableItems.length) {
    return (
      <p className="text-sm text-slate-500 dark:text-slate-400">
        No information available.
      </p>
    );
  }

  return (
    <dl className="grid gap-x-6 sm:grid-cols-2">
      {availableItems.map(([label, value], index) => (
        <div
          key={`${label}-${index}`}
          className="min-w-0 border-b border-slate-100 py-3 dark:border-slate-800"
        >
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {label}
          </dt>

          <dd className="mt-1 break-words text-sm font-medium text-slate-800 dark:text-slate-100">
            {valueOf(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function SocialLinks({ links }) {
  if (!links.length) {
    return (
      <p className="text-sm text-slate-500 dark:text-slate-400">
        No company social links available.
      </p>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {links.map((item) => (
        <a
          key={`${item.label}-${item.url}`}
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-semibold text-slate-700 transition hover:border-orange-300 hover:bg-orange-50 hover:text-orange-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-orange-600 dark:hover:text-orange-400"
        >
          <span className="truncate">{item.label}</span>
          <ArrowUpRight className="h-4 w-4 shrink-0" />
        </a>
      ))}
    </div>
  );
}

function getCompanySocialLinks(prospect, company) {
  const links = [
    {
      label: "Website",
      url: company?.website || prospect.website || prospect.companyDomain,
    },
    {
      label: "LinkedIn",
      url: company?.linkedinUrl || prospect.companyLinkedinUrl,
    },
    {
      label: "Facebook",
      url: company?.facebookUrl,
    },
    {
      label: "Instagram",
      url: company?.instagramUrl || prospect.companyInstagramUrl,
    },
    {
      label: "Twitter / X",
      url: company?.twitterUrl,
    },
    {
      label: "YouTube",
      url: company?.youtubeUrl,
    },
    {
      label: "TikTok",
      url: company?.tiktokUrl,
    },
  ];

  // Parse social links stored in the prospect API response.
  // Example: LinkedIn: https://... | Facebook: https://...
  const rawSocials = prospect.companySocials || "";

  rawSocials.split("|").forEach((item) => {
    const separator = item.indexOf(":");

    if (separator === -1) return;

    const label = item.slice(0, separator).trim();
    const url = item.slice(separator + 1).trim();

    if (label && url && url !== "-") {
      links.push({ label, url });
    }
  });

  // Remove duplicate URLs.
  const unique = new Map();

  links.forEach((item) => {
    const url = externalUrl(item.url);

    if (url && !unique.has(url)) {
      unique.set(url, {
        label: item.label,
        url,
      });
    }
  });

  return [...unique.values()];
}

export default function ProspectDetails() {
  const { prospectId } = useParams();

  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");
    setRecord(null);

    getProspectDetailsApi(prospectId)
      .then((result) => {
        if (active) {
          setRecord(result);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError.response?.data?.message ||
              requestError.message ||
              "Unable to load this prospect.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [prospectId]);

  if (loading) {
    return (
      <main className="mx-auto max-w-7xl p-4 sm:p-6">
        <p
          className="text-sm text-slate-500 dark:text-slate-400"
          role="status"
        >
          Loading prospect profile...
        </p>
      </main>
    );
  }

  if (error || !record?.prospect) {
    return (
      <main className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
        <Link
          to="/prospects/viewall"
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-orange-700 dark:text-slate-300 dark:hover:text-orange-400"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to prospects
        </Link>

        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
        >
          {error || "Prospect not found."}
        </div>
      </main>
    );
  }

  const prospect = record.prospect;
  const company = record.company;

  const fullName =
    [prospect.firstName, prospect.lastName]
      .filter(Boolean)
      .join(" ") ||
    prospect.employeeName ||
    "Prospect";

  const companyName = company?.name || prospect.companyName;

  const companyLocation = [
    company?.city || prospect.city,
    company?.state || prospect.state,
    company?.country || prospect.country,
  ]
    .map(valueOf)
    .filter(Boolean)
    .join(", ");

  const linkedInUrl = externalUrl(
    prospect.linkedinProfileLink || prospect.linkedinProfileLinkSN,
  );

  const companyWebsite = externalUrl(
    company?.website ||
      company?.domain ||
      prospect.website ||
      prospect.companyDomain,
  );

  const companySocialLinks = getCompanySocialLinks(
    prospect,
    company,
  );

  const prospectTenureItems = parseProspectTenure(
    prospect.prospectTenure,
  );

  const prospectDetails = [
    ["Prospect ID", prospect._id],
    ["First name", prospect.firstName],
    ["Last name", prospect.lastName],
    ["Employee code", prospect.employeeCode],
    ["Employee name", prospect.employeeName],
    ["Job title", prospect.specificTitle],
    ["Job level", prospect.jobLevel],
    ["Job role", prospect.jobRole],
    ["Email address", prospect.emailAddress],
    ["Phone number", prospect.phoneNumber],
    ["LinkedIn location", prospect.linkedinLocation],
    ["Employment start date", prospect.linkedinEmploymentStartDate],
    ["Employment end date", prospect.linkedinEmploymentEndDate],
    ["LinkedIn profile", prospect.linkedinProfileLink],
    ["Sales Navigator profile", prospect.linkedinProfileLinkSN],
    ["LinkedIn about", prospect.linkedinAbout],
    ["Profile photo URL", prospect.profilePhotoUrl],
  ];

  const prospectRecordDetails = [
    ["Record date", formatDate(prospect.date)],
    ["Campaign", prospect.campaign],
    ["Status", prospect.status],
    ["Primary reason", prospect.primaryReason],
    ["Dispositions", prospect.dispositions],
    ["RA comment", prospect.raComment],
    ["QA comment", prospect.qaComment],
    ["Call notes", prospect.callNotes],
    ["Auditor name", prospect.auditorName],
    ["Audit date", formatDate(prospect.auditDate)],
    ["EBB status", prospect.ebbStatus],
    ["Uploaded by", prospect.uploadedByName],
    ["Uploaded by ID", prospect.uploadedBy],
    ["Import batch ID", prospect.importBatchId],
    ["Created at", formatDate(prospect.createdAt, true)],
    ["Updated at", formatDate(prospect.updatedAt, true)],
    [
      "LinkedIn last attempted",
      formatDate(prospect.linkedinLastAttemptAt, true),
    ],
    [
      "LinkedIn last updated",
      formatDate(prospect.linkedinLastUpdatedAt, true),
    ],
    ["Version", prospect.__v],
  ];

  const prospectNotes = [
    ["Note 1", prospect.note1],
    ["Note 2", prospect.note2],
    ["Note 3", prospect.note3],
  ];

  const companyDetails = [
    ["Company name", company?.name || prospect.companyName],
    ["Organization ID", company?.organizationId],
    ["Domain", company?.domain || prospect.companyDomain],
    ["Website", company?.website || prospect.website],
    [
      "Company LinkedIn URL",
      company?.linkedinUrl || prospect.companyLinkedinUrl,
    ],
    ["Industry", company?.industry || prospect.industry || prospect.mainIndustry],
    ["Industry detail", company?.industryDetail],
    ["Sub-industry", company?.subIndustry],
    ["Company type", company?.type],
    ["Company size", company?.companySize || prospect.employeeSize],
    [
      "Exact employee size",
      company?.exactEmployeeSize || prospect.seeAllEmployeeSize,
    ],
    ["LinkedIn followers", company?.linkedinFollowers],
    ["Instagram followers", prospect.companyInstagramFollowers],
    ["Instagram following", prospect.companyInstagramFollowing],
    ["Instagram posts", prospect.companyInstagramPosts],
    ["Headquarters", company?.headquarter || companyLocation],
    ["Primary address", company?.primaryAddress],
    ["Address 1", company?.address1 || prospect.address1],
    ["Address 2", company?.address2 || prospect.address2],
    ["City", company?.city || prospect.city],
    ["State", company?.state || prospect.state],
    ["Zipcode", company?.zipcode || prospect.zipcode],
    ["Country", company?.country || prospect.country],
    ["Company email", company?.emailAddress],
    ["Headquarter phone", company?.headquarterPhone],
    ["FAX", company?.FAX],
    ["Address link", company?.addressLink || prospect.addressLink],
    ["Exact revenue", company?.exactRevenue || prospect.exactRevenue],
    ["Revenue", company?.revenue || prospect.revenue],
    ["Annual revenue", company?.annualRevenue],
    ["Revenue link", company?.revenueLink || prospect.revenueLink],
    ["Stock symbol", company?.stockSymbol],
    ["Description", company?.description],
    ["Specialties", company?.specialties],
    ["Keywords", company?.keywords],
    ["Technologies", company?.technologies],
    ["Competitors", company?.competitors],
    ["Total funding", company?.totalFunding],
    ["Latest funding", company?.latestFunding],
    ["Latest funding amount", company?.latestFundingAmount],
    ["Last raised at", formatDate(company?.lastRaisedAt)],
    ["Domain rank", company?.domainRank],
    ["Employees link", company?.employeesLink],
    ["Website as per LinkedIn", company?.websiteAsPerLinkedin],
    ["Sales Navigator link", company?.salesNavigatorLink],
    ["Facebook URL", company?.facebookUrl],
    ["Instagram URL", company?.instagramUrl || prospect.companyInstagramUrl],
    ["Twitter URL", company?.twitterUrl],
    ["TikTok URL", company?.tiktokUrl],
    ["YouTube URL", company?.youtubeUrl],
    ["Company status", company?.status],
    ["HTTP status", company?.httpStatus],
    ["Apollo status", company?.apolloStatus],
    ["ZoomInfo", company?.zoominfo],
    ["QC status", company?.qcStatus],
    ["SIC code", company?.sicCode || prospect.sicCode],
    ["NAICS code", company?.naicsCode || prospect.naicsCode],
    ["Research analyst comments", company?.raComments],
    ["Company call notes", company?.callNotes],
    ["Company note 1", company?.note1],
    ["Company note 2", company?.note2],
    ["Company note 3", company?.note3],
    ["Company uploaded by", company?.uploadedByName],
    ["Company import batch ID", company?.importBatchId],
    ["Company scraped at", formatDate(company?.scrapedAt, true)],
    ["Company created at", formatDate(company?.createdAt, true)],
    ["Company updated at", formatDate(company?.updatedAt, true)],
  ];

  const companySections = company
    ? [
        {
          title: "Company overview",
          items: [
            ["Company name", company.name],
            ["Organization ID", company.organizationId],
            ["Company logo", company.companyLogo],
            ["Description", company.description],
            ["Industry", company.industry],
            ["Industry detail", company.industryDetail],
            ["Sub-industry", company.subIndustry],
            ["Company type", company.type],
            ["Specialties", company.specialties],
            ["Keywords", company.keywords],
            ["Technologies", company.technologies],
          ],
        },
        {
          title: "Headquarters and contact",
          items: [
            ["Headquarters", company.headquarter],
            ["Primary address", company.primaryAddress],
            ["Address 1", company.address1],
            ["Address 2", company.address2],
            ["City", company.city],
            ["State", company.state],
            ["Zipcode", company.zipcode],
            ["Country", company.country],
            ["Email address", company.emailAddress],
            ["Headquarter phone", company.headquarterPhone],
            ["FAX", company.FAX],
            ["Address link", company.addressLink],
          ],
        },
        {
          title: "Employees and company size",
          items: [
            ["Company size", company.companySize],
            ["Exact employee size", company.exactEmployeeSize],
            ["Employee size", company.employeeSize],
            ["Employees link", company.employeesLink],
            ["LinkedIn followers", company.linkedinFollowers],
          ],
        },
        {
          title: "Revenue and funding",
          items: [
            ["Exact revenue", company.exactRevenue],
            ["Revenue", company.revenue],
            ["Annual revenue", company.annualRevenue],
            ["Revenue link", company.revenueLink],
            ["Competitors", company.competitors],
            ["Total funding", company.totalFunding],
            ["Latest funding", company.latestFunding],
            ["Latest funding amount", company.latestFundingAmount],
            ["Last raised at", formatDate(company.lastRaisedAt)],
          ],
        },
        {
          title: "Website and social profiles",
          items: [
            ["Domain", company.domain],
            ["Website", company.website],
            ["Website as per LinkedIn", company.websiteAsPerLinkedin],
            ["LinkedIn URL", company.linkedinUrl],
            ["Sales Navigator link", company.salesNavigatorLink],
            ["Facebook URL", company.facebookUrl],
            ["Instagram URL", company.instagramUrl],
            ["Twitter URL", company.twitterUrl],
            ["TikTok URL", company.tiktokUrl],
            ["YouTube URL", company.youtubeUrl],
            ["Domain rank", company.domainRank],
          ],
        },
        {
          title: "Status and data quality",
          items: [
            ["Status", company.status],
            ["HTTP status", company.httpStatus],
            ["Apollo status", company.apolloStatus],
            ["ZoomInfo", company.zoominfo],
            ["QC status", company.qcStatus],
            ["SIC code", company.sicCode],
            ["NAICS code", company.naicsCode],
          ],
        },
        {
          title: "Research notes and record history",
          items: [
            ["Research analyst comments", company.raComments],
            ["Call notes", company.callNotes],
            ["Note 1", company.note1],
            ["Note 2", company.note2],
            ["Note 3", company.note3],
            ["Uploaded by", company.uploadedByName],
            ["Import batch ID", company.importBatchId],
            ["Scraped at", formatDate(company.scrapedAt, true)],
            ["Created at", formatDate(company.createdAt, true)],
            ["Updated at", formatDate(company.updatedAt, true)],
          ],
        },
      ]
    : [];

  return (
    <main className="mx-auto  space-y-5 p-4 sm:p-6">
      <Link
        to="/prospects/viewall"
        className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 transition hover:text-orange-700 dark:text-slate-300 dark:hover:text-orange-400"
      >
        <ArrowLeft className="h-4 w-4" />
        All prospects
      </Link>

      {/* Prospect header */}
      <section className={`${cardClass} overflow-hidden`}>
        <div className="h-2 bg-gradient-to-r from-orange-500 via-amber-400 to-orange-200" />

        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-7">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-orange-100 bg-orange-50 text-2xl font-bold text-orange-700 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300">
            {prospect.profilePhotoUrl ? (
              <img
                src={prospect.profilePhotoUrl}
                alt={`${fullName} profile`}
                className="h-full w-full object-cover"
                onError={(event) => {
                  event.currentTarget.style.display = "none";
                }}
              />
            ) : (
              fullName
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part[0])
                .join("")
                .toUpperCase()
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">
                {fullName}
              </h1>

              {prospect.status && (
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                  {prospect.status}
                </span>
              )}
            </div>

            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {[prospect.specificTitle, companyName]
                .filter(Boolean)
                .join(" · ") || "Prospect profile"}
            </p>

            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600 dark:text-slate-300">
              {prospect.emailAddress && prospect.emailAddress !== "-" && (
                <a
                  href={`mailto:${prospect.emailAddress}`}
                  className="inline-flex items-center gap-1.5 hover:text-orange-700 dark:hover:text-orange-400"
                >
                  <Mail className="h-4 w-4" />
                  {prospect.emailAddress}
                </a>
              )}

              {companyLocation && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4" />
                  {companyLocation}
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2">
            {prospect.phoneNumber &&
              prospect.phoneNumber !== "-" && (
                <a
                  href={`tel:${prospect.phoneNumber}`}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Phone className="h-4 w-4" />
                  Call
                </a>
              )}

            {linkedInUrl && (
              <a
                href={linkedInUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-700"
              >
                LinkedIn
                <ArrowUpRight className="h-4 w-4" />
              </a>
            )}

            {companyWebsite && (
              <a
                href={companyWebsite}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Globe2 className="h-4 w-4" />
                Website
              </a>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
        <div className="space-y-5">
          <DetailsCard title="Prospect details" icon={UserRound}>
            <DetailList items={prospectDetails} />
          </DetailsCard>

          <DetailsCard title="Prospect tenure" icon={BriefcaseBusiness}>
            <DetailList
              items={[
                ...prospectTenureItems,
                [
                  "Employment start date",
                  prospect.linkedinEmploymentStartDate,
                ],
                [
                  "Employment end date",
                  prospect.linkedinEmploymentEndDate,
                ],
                ["LinkedIn location", prospect.linkedinLocation],
              ]}
            />
          </DetailsCard>

          <DetailsCard title="About and record information" icon={BriefcaseBusiness}>
            <DetailList items={prospectRecordDetails} />
          </DetailsCard>

          <DetailsCard title="LinkedIn summary" icon={UserRound}>
            <p className="whitespace-pre-wrap break-words text-sm leading-7 text-slate-700 dark:text-slate-300">
              {valueOf(prospect.linkedinAbout) ||
                "No LinkedIn summary available."}
            </p>
          </DetailsCard>

          <DetailsCard title="Prospect notes" icon={BriefcaseBusiness}>
            <DetailList items={prospectNotes} />
          </DetailsCard>
        </div>

        <aside className="space-y-5">
          <DetailsCard
            title="Company details and social profiles"
            icon={Building2}
          >
            <div className="space-y-5">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {companyName || "Company information"}
                </h3>

                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {company?.domain ||
                    prospect.companyDomain ||
                    "No domain available"}
                </p>
              </div>

              <DetailList items={companyDetails} />

              <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
                  Company social media and website links
                </h3>

                <SocialLinks links={companySocialLinks} />
              </div>
            </div>
          </DetailsCard>

          <DetailsCard title="Location" icon={MapPin}>
            <DetailList
              items={[
                ["Address", prospect.address1],
                ["Address line 2", prospect.address2],
                ["City", prospect.city],
                ["State / region", prospect.state],
                ["Postal code", prospect.zipcode],
                ["Country", prospect.country],
                ["Address link", prospect.addressLink],
              ]}
            />

            {externalUrl(prospect.addressLink) && (
              <a
                href={externalUrl(prospect.addressLink)}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-orange-700 hover:underline dark:text-orange-400"
              >
                Open address
                <ArrowUpRight className="h-4 w-4" />
              </a>
            )}
          </DetailsCard>
        </aside>
      </div>

      {/* Additional company fields, only when company API data exists */}
      {company && (
        <DetailsCard title="Full company information" icon={Building2}>
          <div className="grid gap-5 xl:grid-cols-2">
            {companySections.map((section) => (
              <section
                key={section.title}
                className="min-w-0 rounded-xl border border-slate-100 p-4 dark:border-slate-800"
              >
                <h3 className="mb-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                  {section.title}
                </h3>

                <DetailList items={section.items} />
              </section>
            ))}
          </div>
        </DetailsCard>
      )}
    </main>
  );
}

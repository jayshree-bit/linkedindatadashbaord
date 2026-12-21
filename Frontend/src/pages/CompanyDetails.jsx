import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  BadgeDollarSign,
  Building2,
  CalendarDays,
  ExternalLink,
  Globe2,
  Landmark,
  Mail,
  MapPin,
  Phone,
  Users,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { getCompanyApi } from "../services/dataService";

const cardClass =
  "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900";

const displayValue = (value) => {
  if (value === null || value === undefined || value === "") return null;
  return String(value);
};

const toExternalUrl = (value) => {
  const text = displayValue(value);
  if (!text) return null;
  return /^https?:\/\//i.test(text) ? text : `https://${text}`;
};

function InfoCard({ title, icon: Icon, children, className = "" }) {
  return (
    <section className={`${cardClass} p-5 sm:p-6 ${className}`}>
      <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
        <Icon className="h-4 w-4 text-orange-600 dark:text-orange-400" />
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function DetailList({ items }) {
  const availableItems = items.filter(([, value]) => displayValue(value));
  if (!availableItems.length) {
    return <p className="text-sm text-slate-500 dark:text-slate-400">No information available.</p>;
  }

  return (
    <dl className="grid gap-x-6 sm:grid-cols-2">
      {availableItems.map(([label, value]) => (
        <div
          key={label}
          className="border-b border-slate-100 py-3 last:border-0 dark:border-slate-800"
        >
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {label}
          </dt>
          <dd className="mt-1 break-words text-sm font-medium text-slate-800 dark:text-slate-100">
            {displayValue(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function CompanyDetails() {
  const { companyId } = useParams();
  const [company, setCompany] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setCompany(null);

    getCompanyApi(companyId)
      .then((record) => {
        if (active) {
          setCompany(record);
          setLogoFailed(false);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError.response?.data?.message ||
              requestError.message ||
              "Unable to load this company.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [companyId]);

  if (loading) {
    return (
      <main className="mx-auto max-w-7xl p-4 sm:p-6">
        <p className="text-sm text-slate-500 dark:text-slate-400" role="status">
          Loading company profile...
        </p>
      </main>
    );
  }

  if (error || !company) {
    return (
      <main className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
        <Link
          to="/companies"
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-orange-700 dark:text-slate-300 dark:hover:text-orange-400"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to companies
        </Link>
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
        >
          {error || "Company not found."}
        </div>
      </main>
    );
  }

  const location = [company.city, company.state, company.country]
    .map(displayValue)
    .filter(Boolean)
    .join(", ");
  const website = toExternalUrl(company.website || company.domain);
  const linkedin = toExternalUrl(company.linkedinUrl);
  const status = displayValue(company.qcStatus || company.status);
  const metrics = [
    { label: "Company size", value: company.companySize, icon: Users },
    { label: "Industry", value: company.industry, icon: Building2 },
    { label: "Headquarters", value: location, icon: MapPin },
    { label: "Annual revenue", value: company.annualRevenue || company.revenue, icon: BadgeDollarSign },
  ].filter((metric) => displayValue(metric.value));

  const links = [
    ["Website", company.website || company.domain, Globe2],
    ["LinkedIn", company.linkedinUrl, ExternalLink],
    ["Facebook", company.facebookUrl, ExternalLink],
    ["Instagram", company.instagramUrl, ExternalLink],
    ["X / Twitter", company.twitterUrl, ExternalLink],
    ["TikTok", company.tiktokUrl, ExternalLink],
    ["YouTube", company.youtubeUrl, ExternalLink],
  ].filter(([, value]) => displayValue(value));

  return (
    <main className="mx-auto space-y-5 p-4 sm:p-6">
      <Link
        to="/companies"
        className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 transition hover:text-orange-700 dark:text-slate-300 dark:hover:text-orange-400"
      >
        <ArrowLeft className="h-4 w-4" />
        All companies
      </Link>

      <section className={`${cardClass} overflow-hidden`}>
        <div className="h-2 bg-gradient-to-r from-orange-500 via-amber-400 to-orange-200" />
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-7">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 text-2xl font-bold text-orange-700 dark:border-slate-700 dark:bg-slate-800 dark:text-orange-300">
            {company.companyLogo && !logoFailed ? (
              <img
                src={company.companyLogo}
                alt={`${company.name || "Company"} logo`}
                className="h-full w-full object-contain p-2"
                onError={() => setLogoFailed(true)}
              />
            ) : (
              (company.name || "C").slice(0, 1).toUpperCase()
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">
                {company.name || "Company profile"}
              </h1>
              {status && (
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                  {status}
                </span>
              )}
            </div>
            <p className="mt-1 break-all text-sm text-slate-500 dark:text-slate-400">
              {company.domain || company.website || "Company overview"}
            </p>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600 dark:text-slate-300">
              {company.industry && (
                <span className="inline-flex items-center gap-1.5">
                  <Building2 className="h-4 w-4" />
                  {company.industry}
                </span>
              )}
              {location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4" />
                  {location}
                </span>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {website && (
              <a
                href={website}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-700"
              >
                Visit website
                <ArrowUpRight className="h-4 w-4" />
              </a>
            )}
            {linkedin && (
              <a
                href={linkedin}
                target="_blank"
                rel="noreferrer"
                aria-label="Open LinkedIn company page"
                className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                LinkedIn
              </a>
            )}
          </div>
        </div>
      </section>

      {metrics.length > 0 && (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map(({ label, value, icon: Icon }) => (
            <article key={label} className={`${cardClass} p-4`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {label}
                  </p>
                  <p className="mt-2 truncate text-lg font-bold text-slate-900 dark:text-white" title={String(value)}>
                    {value}
                  </p>
                </div>
                <span className="rounded-xl bg-orange-50 p-2 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300">
                  <Icon className="h-5 w-5" />
                </span>
              </div>
            </article>
          ))}
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.8fr)]">
        <div className="space-y-5">
          <InfoCard title="About" icon={Building2}>
            {company.description ? (
              <p className="whitespace-pre-line text-sm leading-7 text-slate-600 dark:text-slate-300">
                {company.description}
              </p>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No company description available.
              </p>
            )}
          </InfoCard>

          <InfoCard title="Company details" icon={Landmark}>
            <DetailList
              items={[
                ["Organization ID", company.organizationId],
                ["Industry", company.industry],
                ["Industry detail", company.industryDetail],
                ["Sub-industry", company.subIndustry],
                ["Company type", company.type],
                ["Company size", company.companySize],
                ["Exact employee size", company.exactEmployeeSize],
                ["LinkedIn followers", company.linkedinFollowers],
                ["Specialties", company.specialties],
                ["Keywords", company.keywords],
                ["Technologies", company.technologies],
                ["Stock symbol", company.stockSymbol],
                ["SIC code", company.sicCode],
                ["NAICS code", company.naicsCode],
              ]}
            />
          </InfoCard>

          <InfoCard title="Funding and revenue" icon={BadgeDollarSign}>
            <DetailList
              items={[
                ["Annual revenue", company.annualRevenue],
                ["Revenue range", company.revenue],
                ["Exact revenue", company.exactRevenue],
                ["Total funding", company.totalFunding],
                ["Latest funding round", company.latestFunding],
                ["Latest funding amount", company.latestFundingAmount],
                ["Last raised", company.lastRaisedAt],
                ["Competitors", company.competitors],
              ]}
            />
          </InfoCard>

          {(company.raComments || company.callNotes || company.note1 || company.note2 || company.note3) && (
            <InfoCard title="Notes" icon={CalendarDays}>
              <DetailList
                items={[
                  ["Research analyst comments", company.raComments],
                  ["Call notes", company.callNotes],
                  ["Note 1", company.note1],
                  ["Note 2", company.note2],
                  ["Note 3", company.note3],
                ]}
              />
            </InfoCard>
          )}
        </div>

        <aside className="space-y-5">
          <InfoCard title="Headquarters & contact" icon={MapPin}>
            <DetailList
              items={[
                ["Headquarters", company.headquarter],
                ["Address", company.primaryAddress || company.address1],
                ["Address line 2", company.address2],
                ["City", company.city],
                ["State / region", company.state],
                ["Postal code", company.zipcode],
                ["Country", company.country],
                ["Phone", company.headquarterPhone],
                ["Fax", company.FAX],
                ["Email", company.emailAddress],
              ]}
            />
            {(company.headquarterPhone || company.emailAddress) && (
              <div className="mt-4 flex flex-wrap gap-2">
                {company.headquarterPhone && (
                  <a
                    href={`tel:${company.headquarterPhone}`}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Phone className="h-4 w-4" />
                    Call
                  </a>
                )}
                {company.emailAddress && (
                  <a
                    href={`mailto:${company.emailAddress}`}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Mail className="h-4 w-4" />
                    Email
                  </a>
                )}
              </div>
            )}
          </InfoCard>

          <InfoCard title="Online presence" icon={Globe2}>
            {links.length ? (
              <ul className="space-y-1">
                {links.map(([label, value, Icon]) => {
                  const href = toExternalUrl(value);
                  return (
                    <li key={label}>
                      <a
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm text-slate-700 transition hover:bg-slate-50 hover:text-orange-700 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-orange-300"
                      >
                        <span className="inline-flex min-w-0 items-center gap-2">
                          <Icon className="h-4 w-4 shrink-0 text-slate-400" />
                          {label}
                        </span>
                        <span className="inline-flex min-w-0 items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                          <span className="max-w-40 truncate">
                            {String(value).replace(/^https?:\/\//i, "")}
                          </span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No company links available.
              </p>
            )}
          </InfoCard>

          <InfoCard title="Record information" icon={CalendarDays}>
            <DetailList
              items={[
                ["Uploaded by", company.uploadedByName],
                ["Created", company.createdAt ? new Date(company.createdAt).toLocaleDateString() : null],
                ["Last updated", company.updatedAt ? new Date(company.updatedAt).toLocaleDateString() : null],
                ["Last scraped", company.scrapedAt],
                ["HTTP status", company.httpStatus],
                ["Apollo status", company.apolloStatus],
                ["ZoomInfo", company.zoominfo],
                ["Domain rank", company.domainRank],
              ]}
            />
          </InfoCard>
        </aside>
      </div>
    </main>
  );
}

export const documentTypes = {
  rc: {
    label: "Registration certificate",
    shortLabel: "RC",
    fields: [
      { key: "registration", label: "Registration number", type: "text" },
      { key: "owner", label: "Registered owner", type: "text" },
      { key: "validUntil", label: "Registration valid until", type: "date" },
    ],
  },
  licence: {
    label: "Driving licence",
    shortLabel: "Driving licence",
    fields: [
      { key: "licenceNumber", label: "Licence number", type: "text" },
      { key: "holder", label: "Licence holder", type: "text" },
      { key: "validUntil", label: "Licence valid until", type: "date" },
    ],
  },
  insurance: {
    label: "Insurance policy",
    shortLabel: "Insurance",
    fields: [
      { key: "registration", label: "Insured vehicle number", type: "text" },
      { key: "policyNumber", label: "Policy number", type: "text" },
      { key: "validFrom", label: "Cover starts", type: "date" },
      { key: "validUntil", label: "Cover ends", type: "date" },
    ],
  },
};

const normalizeRegistration = (value = "") =>
  value.toUpperCase().replace(/[^A-Z0-9]/g, "");

const normalizeName = (value = "") =>
  value.toUpperCase().replace(/[^A-Z0-9]/g, "");

export function getDocumentStatus(document, today = new Date()) {
  const endDate = parseDate(document?.validUntil);
  if (!endDate) return { status: "needs-review", label: "Date not confirmed" };

  const todayDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const startDate = parseDate(document?.validFrom);
  if (startDate && startDate > todayDate) {
    return { status: "not-started", label: "Not yet active" };
  }
  if (endDate < todayDate) return { status: "expired", label: "Expired" };
  return { status: "current", label: "In date" };
}

export function parseDate(value) {
  if (!value) return null;
  const match = String(value).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [, year, month, day] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (
    date.getFullYear() !== Number(year) ||
    date.getMonth() !== Number(month) - 1 ||
    date.getDate() !== Number(day)
  ) {
    return null;
  }
  return date;
}

export function getFindings(documents, today = new Date()) {
  const findings = [];
  const rc = documents.rc ?? {};
  const licence = documents.licence ?? {};
  const insurance = documents.insurance ?? {};

  for (const [type, config] of Object.entries(documentTypes)) {
    const document = documents[type] ?? {};
    if (!document.fileName && !hasValues(document)) {
      findings.push({
        severity: "review",
        title: `${config.shortLabel} not added`,
        detail: "Add this document to complete the cross-document review.",
      });
      continue;
    }

    for (const field of config.fields) {
      if (!document[field.key]) {
        findings.push({
          severity: "review",
          title: `${config.shortLabel}: ${field.label} not confirmed`,
          detail: "Check the document or enter this value if it is available.",
        });
      }
    }

    const status = getDocumentStatus(document, today);
    if (status.status === "expired") {
      findings.push({
        severity: "alert",
        title: `${config.shortLabel} appears expired`,
        detail: `Validity ended on ${formatDate(document.validUntil)}.`,
      });
    } else if (status.status === "not-started") {
      findings.push({
        severity: "review",
        title: `${config.shortLabel} is not yet active`,
        detail: `Cover starts on ${formatDate(document.validFrom)}.`,
      });
    } else if (status.status === "needs-review" && document.validUntil) {
      findings.push({
        severity: "review",
        title: `${config.shortLabel}: validity date needs review`,
        detail: "Enter a valid date in the date field to check its status.",
      });
    }

    if (type === "insurance") {
      const start = parseDate(document.validFrom);
      const end = parseDate(document.validUntil);
      if (start && end && start > end) {
        findings.push({
          severity: "alert",
          title: "Insurance dates appear inconsistent",
          detail: "The cover start date is after the cover end date.",
        });
      }
    }
  }

  if (rc.registration && insurance.registration) {
    if (
      normalizeRegistration(rc.registration) !==
      normalizeRegistration(insurance.registration)
    ) {
      findings.push({
        severity: "alert",
        title: "Vehicle registration numbers do not match",
        detail: "Compare the RC and insurance entries with the original documents.",
      });
    }
  } else if (rc.registration || insurance.registration) {
    findings.push({
      severity: "review",
      title: "Vehicle registration comparison is incomplete",
      detail: "A registration number is needed from both the RC and insurance.",
    });
  }

  if (rc.owner && licence.holder) {
    if (normalizeName(rc.owner) !== normalizeName(licence.holder)) {
      findings.push({
        severity: "review",
        title: "Names differ across documents",
        detail:
          "The registered owner and licence holder can be different people; confirm the relationship rather than treating this as a mismatch.",
      });
    }
  }

  if (findings.length === 0) {
    findings.push({
      severity: "clear",
      title: "No date or consistency issues found",
      detail: "Review the extracted values against the originals before proceeding.",
    });
  }
  return findings;
}

function hasValues(document) {
  return document && Object.values(document).some((value) => Boolean(value));
}

function formatDate(value) {
  const date = parseDate(value);
  return date
    ? new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(date)
    : value;
}
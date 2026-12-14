export const documentTypes = {
  rc: {
    label: "Registration certificate",
    shortLabel: "RC",
    fields: [
      { key: "registration", label: "Registration number", type: "text" },
      { key: "owner", label: "Registered owner", type: "text" },
      { key: "chassis", label: "Chassis number", type: "text" },
      { key: "engine", label: "Engine number", type: "text" },
      { key: "makeModel", label: "Vehicle make/model", type: "text" },
      { key: "vehicleClass", label: "Vehicle class", type: "text" },
      { key: "registrationDate", label: "Registration date", type: "date" },
      { key: "validUntil", label: "Registration valid until", type: "date" },
    ],
  },
  licence: {
    label: "Driving licence",
    shortLabel: "Driving licence",
    fields: [
      { key: "licenceNumber", label: "Licence number", type: "text" },
      { key: "holder", label: "Licence holder", type: "text" },
      { key: "dob", label: "Date of birth", type: "date" },
      { key: "issueDate", label: "Issue date", type: "date" },
      { key: "validUntil", label: "Licence valid until", type: "date" },
      { key: "vehicleClass", label: "Vehicle class", type: "text" },
    ],
  },
  insurance: {
    label: "Insurance policy",
    shortLabel: "Insurance",
    fields: [
      { key: "registration", label: "Insured vehicle number", type: "text" },
      { key: "policyNumber", label: "Policy number", type: "text" },
      { key: "insurer", label: "Insurer", type: "text" },
      { key: "policyholder", label: "Policyholder", type: "text" },
      { key: "chassis", label: "Chassis number", type: "text" },
      { key: "engine", label: "Engine number", type: "text" },
      { key: "makeModel", label: "Vehicle make/model", type: "text" },
      { key: "policyType", label: "Policy type", type: "text" },
      { key: "validFrom", label: "Cover starts", type: "date" },
      { key: "validUntil", label: "Cover ends", type: "date" },
    ],
  },
};

const RISK_WEIGHTS = {
  registrationMismatch: 40,
  chassisMismatch: 38,
  engineMismatch: 32,
  policyTimeline: 36,
  licenceTimeline: 32,
  policyDateOrder: 18,
  nameMismatch: 12,
  vehicleMismatch: 18,
  coverageMismatch: 25,
  duplicate: 30,
  tampering: 24,
};

export function normalizeRegistration(value = "") {
  return String(value).toUpperCase().replace(/[^A-Z0-9]/g, "")
    .replace(/([A-Z]{2})(O)(?=\d)/g, "$1D");
}

const normalizeAlphanumeric = (value = "") =>
  String(value).toUpperCase().replace(/[^A-Z0-9]/g, "");

export function normalizeName(value = "") {
  return String(value).toUpperCase()
    .replace(/[^A-Z ]/g, " ")
    .replace(/\b(SMT|SRI|MR|MRS|MISS|SHRI)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function fuzzyNames(a, b) {
  const left = normalizeName(a);
  const right = normalizeName(b);
  if (!left || !right) return { match: false, score: 0 };
  if (left === right) return { match: true, score: 1 };
  const wordsLeft = left.split(" ").filter(Boolean);
  const wordsRight = right.split(" ").filter(Boolean);
  const shared = wordsLeft.filter((word) => wordsRight.includes(word)).length;
  const score = shared / Math.max(wordsLeft.length, wordsRight.length);
  return { match: score >= 0.67, score };
}

export function getDocumentStatus(document, today = new Date()) {
  const endDate = parseDate(document?.validUntil);
  if (!endDate) return { status: "needs-review", label: "Date not confirmed" };

  const todayDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const startDate = parseDate(document?.validFrom);
  if (startDate && startDate > todayDate) return { status: "not-started", label: "Not yet active" };
  if (endDate < todayDate) return { status: "expired", label: "Expired" };
  return { status: "current", label: "In date" };
}

export function parseDate(value) {
  if (!value) return null;
  const match = String(value).trim().match(/^((\d{4})-(\d{2})-(\d{2}))$/);
  if (!match) return null;
  const year = Number(match[2]);
  const month = Number(match[3]);
  const day = Number(match[4]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

function makeFinding({ severity = "review", category, title, detail, field, left, right, expected, actual, reason, action, weight = 0 }) {
  return { severity, category, title, detail, field, left, right, expected, actual, reason, action, weight };
}

export function getInvestigationReport(documents, today = new Date(), claim = {}) {
  const rc = documents.rc ?? {};
  const licence = documents.licence ?? {};
  const insurance = documents.insurance ?? {};
  const findings = [];
  const explanations = [];

  for (const [type, config] of Object.entries(documentTypes)) {
    const document = documents[type] ?? {};
    if (!document.fileName && !hasValues(document)) {
      findings.push(makeFinding({ severity: "review", category: "missing", title: `${config.shortLabel} not added`, detail: "Add this document to complete the investigation." }));
      continue;
    }

    for (const field of config.fields) {
      if (!document[field.key]) {
        findings.push(makeFinding({ severity: "review", category: "missing", field: `${config.shortLabel} · ${field.label}`, title: `${config.shortLabel}: ${field.label} not confirmed`, detail: "Check the original document or enter this value manually.", action: `Verify ${field.label} on the original ${config.label}.` }));
      }
    }

    const status = getDocumentStatus(document, today);
    if (status.status === "expired") {
      findings.push(makeFinding({ severity: "alert", category: "validity", title: `${config.shortLabel} appears expired`, detail: `Validity ended on ${formatDate(document.validUntil)}.`, field: `${config.shortLabel} validity`, actual: formatDate(document.validUntil), expected: "Validity covers the relevant date", reason: "The recorded end date is before the reference date.", action: `Verify the ${config.shortLabel} validity against the original document.` }));
    } else if (status.status === "not-started") {
      findings.push(makeFinding({ severity: "review", category: "validity", title: `${config.shortLabel} is not yet active`, detail: `Cover starts on ${formatDate(document.validFrom)}.` }));
    }

    if (type === "insurance") {
      const start = parseDate(document.validFrom);
      const end = parseDate(document.validUntil);
      if (start && end && start > end) {
        findings.push(makeFinding({ severity: "alert", category: "policyTimeline", title: "Insurance dates appear inconsistent", field: "Policy validity period", left: formatDate(document.validFrom), right: formatDate(document.validUntil), expected: "Start date before end date", actual: "Start date after end date", reason: "The policy coverage period is reversed.", action: "Verify the policy dates and request an insurer statement if needed.", weight: RISK_WEIGHTS.policyDateOrder }));
      }
      const confidenceFields = Object.keys(document).filter((key) => key.endsWith("Confidence")).map((key) => ({ key, value: document[key] }));
      for (const item of confidenceFields) {
        if (Number(item.value) > 0 && Number(item.value) < 65) {
          findings.push(makeFinding({ severity: "review", category: "ocr", title: `OCR uncertainty: ${item.key.replace("Confidence", "")}`, detail: "Low OCR confidence should be manually corrected and was not used as fraud evidence." }));
        }
      }
    }
  }

  compareIdentity("Vehicle registration", rc.registration, insurance.registration, findings, "registrationMismatch", 0.95);
  compareIdentity("Chassis number", rc.chassis, insurance.chassis, findings, "chassisMismatch", 0.9);
  compareIdentity("Engine number", rc.engine, insurance.engine, findings, "engineMismatch", 0.88);

  if (rc.makeModel && insurance.makeModel) {
    const left = normalizeAlphanumeric(rc.makeModel);
    const right = normalizeAlphanumeric(insurance.makeModel);
    if (left !== right && fuzzyText(left, right) < 0.72) {
      findings.push(makeFinding({ severity: "review", category: "vehicleMismatch", title: "Vehicle make/model differs", field: "Make/model", left: rc.makeModel, right: insurance.makeModel, expected: "Matching make and model", actual: "Descriptions differ", reason: "The RC and policy descriptions do not appear to describe the same model.", action: "Verify both records and the exact variant.", weight: RISK_WEIGHTS.vehicleMismatch }));
    }
  }

  if (rc.owner && insurance.policyholder) {
    const nameComparison = fuzzyNames(rc.owner, insurance.policyholder);
    if (!nameComparison.match) {
      findings.push(makeFinding({ severity: "review", category: "nameMismatch", title: "Owner and policyholder names differ", field: "Owner / policyholder", left: rc.owner, right: insurance.policyholder, expected: "Minor legitimate spelling differences", actual: "Names do not substantially match", reason: "The names may be different policy parties, or OCR may be incorrect.", action: "Confirm the policyholder relationship and spelling on both original documents.", weight: RISK_WEIGHTS.nameMismatch }));
    }
  }

  if (rc.owner && licence.holder) {
    const ownerLicenceName = fuzzyNames(rc.owner, licence.holder);
    if (!ownerLicenceName.match) {
      findings.push(makeFinding({ severity: "review", category: "nameMismatch", title: "Names differ across RC and licence", field: "Registered owner / licence holder", left: rc.owner, right: licence.holder, expected: "Minor spelling differences or a disclosed authorized relationship", actual: "Names do not substantially match", reason: "An owner and licence holder can legitimately differ; OCR or OCR uncertainty should also be checked.", action: "Confirm the claimant relationship and verify both originals." }));
    }
  }

  const accidentDate = claim.accidentDate ? parseDate(claim.accidentDate) : null;
  if (accidentDate) {
    const policyStart = parseDate(insurance.validFrom);
    const policyEnd = parseDate(insurance.validUntil);
    if (policyStart && accidentDate < policyStart) {
      findings.push(makeFinding({ severity: "alert", category: "policyTimeline", title: "Accident occurred before policy commencement", field: "Accident date / policy start", left: formatDate(claim.accidentDate), right: formatDate(insurance.validFrom), expected: "Accident on or after policy start", actual: "Accident predates policy commencement", reason: "The documented accident date falls outside the active coverage period.", action: "Verify the accident date and obtain the insurer's policy commencement record.", weight: RISK_WEIGHTS.policyTimeline }));
    }
    if (policyEnd && accidentDate > policyEnd) {
      findings.push(makeFinding({ severity: "alert", category: "policyTimeline", title: "Accident occurred after policy expiry", field: "Accident date / policy end", left: formatDate(claim.accidentDate), right: formatDate(insurance.validUntil), expected: "Accident before policy expiry", actual: "Accident postdates policy expiry", reason: "The accident is outside the recorded policy period.", action: "Verify expiry, grace or renewal periods with the insurer.", weight: RISK_WEIGHTS.policyTimeline }));
    }
    const dlEnd = parseDate(licence.validUntil);
    if (dlEnd && accidentDate > dlEnd) {
      findings.push(makeFinding({ severity: "alert", category: "licenceTimeline", title: "Licence expired on accident date", field: "Accident date / licence validity", left: formatDate(claim.accidentDate), right: formatDate(insurance.validUntil), expected: "Licence valid on accident date", actual: "Licence validity ended before accident", reason: "The licence was not valid on the supplied accident date.", action: "Verify the licence validity and learner/renewal status.", weight: RISK_WEIGHTS.licenceTimeline }));
    }
  }

  if (claim.claimType && insurance.policyType) {
    const claimType = String(claim.claimType).toLowerCase();
    const policyType = String(insurance.policyType).toLowerCase();
    if ((claimType.includes("own") || claimType.includes("damage") && !claimType.includes("third")) &&
        (policyType.includes("third") && !policyType.includes("comprehensive") && !policyType.includes("own"))) {
      findings.push(makeFinding({ severity: "alert", category: "coverageMismatch", title: "Own-damage claim may not fit third-party-only policy", field: "Claim type / policy type", left: claim.claimType, right: insurance.policyType, expected: "Own-damage cover or comprehensive policy", actual: "Third-party-only or incompatible cover", reason: "The supplied claim type may not be covered by a third-party-only policy.", action: "Check policy endorsements, add-ons and insurer confirmation.", weight: RISK_WEIGHTS.coverageMismatch }));
    }
  }

  if (claim.declaredDriver && licence.holder) {
    const driver = fuzzyNames(claim.declaredDriver, licence.holder);
    if (!driver.match) {
      findings.push(makeFinding({ severity: "review", category: "nameMismatch", title: "Declared driver differs from licence holder", field: "Driver / licence holder", left: claim.declaredDriver, right: licence.holder, expected: "Driver identity matching a valid licence", actual: "Names do not substantially match", reason: "The licence holder and declared driver may be different people; this is not conclusive by itself.", action: "Verify whether the declared driver was permitted under the licence and policy." }));
    }
  }

  if (rc.vehicleClass && licence.vehicleClass) {
    const rcClass = normalizeAlphanumeric(rc.vehicleClass);
    const dlClass = normalizeAlphanumeric(licence.vehicleClass);
    if (rcClass && dlClass && rcClass !== dlClass && !rcClass.includes(dlClass) && !dlClass.includes(rcClass)) {
      findings.push(makeFinding({ severity: "review", category: "vehicleMismatch", title: "Vehicle category may be incompatible with licence class", field: "RC vehicle class / DL class", left: rc.vehicleClass, right: licence.vehicleClass, expected: "DL class authorizes the RC vehicle category", actual: "Classes differ", reason: "The vehicle category and licence authorization should be checked.", action: "Compare the DL endorsement/COV with the vehicle category." }));
    }
  }

  const duplicateSignals = [];
  if (claim.claimReference && claim.knownClaimReferences?.includes(claim.claimReference)) duplicateSignals.push("Repeated claim reference");
  if (insurance.policyNumber && claim.knownPolicyNumbers?.includes(normalizeAlphanumeric(insurance.policyNumber))) duplicateSignals.push("Repeated policy number");
  if (rc.registration && claim.knownRegistrations?.includes(normalizeRegistration(rc.registration))) duplicateSignals.push("Same vehicle in another claim");
  if (claim.accidentDescription && claim.knownDescriptions?.includes(claim.accidentDescription.toLowerCase())) duplicateSignals.push("Repeated accident description");
  if (duplicateSignals.length) {
    findings.push(makeFinding({ severity: "alert", category: "duplicate", title: "Potential duplicate claim indicators", field: "Claim identity history", actual: duplicateSignals.join("; "), expected: "No repeated claim identifiers or descriptions", reason: "One or more supplied historical claim identifiers appear to repeat.", action: "Search claim history and verify whether this is a legitimate renewal, supplement or duplicate.", weight: RISK_WEIGHTS.duplicate }));
  }

  if (claim.tamperingIndicators?.length) {
    findings.push(makeFinding({ severity: "alert", category: "tampering", title: "Document tampering indicators supplied", field: "Document integrity", actual: claim.tamperingIndicators.join("; "), expected: "Consistent fonts, dates and image integrity", reason: "Tampering indicators require evidence and were not inferred by OCR alone.", action: "Preserve originals and obtain forensic or issuing-authority verification.", weight: RISK_WEIGHTS.tampering }));
  }

  for (const finding of findings) {
    if (finding.category === "ocr") explanations.push("OCR uncertainty is listed for manual correction and does not increase the fraud score.");
  }
  if (findings.length === 0) findings.push(makeFinding({ severity: "clear", category: "clear", title: "No evidence-supported issues found", detail: "Review the extracted values against the originals; absence of findings is not official verification." }));

  const weighted = new Set();
  let score = 0;
  for (const finding of findings) {
    if (finding.weight && !weighted.has(finding.category)) {
      weighted.add(finding.category);
      score += finding.weight;
    }
  }
  score = Math.min(100, score);
  const risk = score <= 20 ? "Low Risk" : score <= 50 ? "Medium Risk" : "High Risk";

  return {
    findings,
    score,
    risk,
    scoreReasons: findings.filter((finding) => finding.weight).map((finding) => `${finding.title} (+${finding.weight})`),
    agentAnalysis: buildAgentAnalysis(findings, score, risk),
    explanations,
  };
}

function compareIdentity(field, leftValue, rightValue, findings, category, threshold) {
  if (!leftValue || !rightValue) return;
  const left = normalizeRegistration(leftValue);
  const right = normalizeRegistration(rightValue);
  if (left !== right) {
    const similarity = similarityRatio(left, right);
    const severity = similarity >= threshold ? "review" : "alert";
    const weight = category === "registrationMismatch" ? RISK_WEIGHTS.registrationMismatch
      : category === "chassisMismatch" ? RISK_WEIGHTS.chassisMismatch
      : RISK_WEIGHTS.engineMismatch;
    findings.push(makeFinding({ severity, category, title: category === "registrationMismatch" ? "Vehicle registration numbers do not match — registration mismatch" : `${field} mismatch`, field, left: leftValue, right: rightValue, expected: `Matching ${field.toLowerCase()}`, actual: "Values do not match", reason: similarity >= threshold ? "The values are close but not identical, so OCR or a minor transcription error remains possible." : "The values differ substantially across independent documents.", action: `Verify ${field.toLowerCase()} on the original RC and insurance document.`, weight }));
  }
}

function similarityRatio(left, right) {
  if (!left || !right) return 0;
  if (left === right) return 1;
  let distance = 0;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) if (left[i] !== right[i]) distance += 1;
  return 1 - distance / length;
}

function fuzzyText(left, right) {
  return similarityRatio(normalizeAlphanumeric(left), normalizeAlphanumeric(right));
}

function buildAgentAnalysis(findings, score, risk) {
  const substantial = findings.filter((finding) => finding.category !== "missing" && finding.category !== "ocr" && finding.category !== "clear");
  if (!substantial.length) return `No evidence-supported inconsistency was identified. Overall investigation priority is ${String(risk).toLowerCase()} (${score}/100). Continue to verify documents with original and authorized sources.`;
  const top = substantial.slice(0, 3).map((finding) => finding.title).join("; ");
  return `The deterministic engine identified: ${top}. OCR uncertainty was kept separate from fraud evidence. Review the listed original values and possible explanations (OCR error, incorrect data entry, wrong policy/document, or genuine discrepancy). Overall investigation priority is ${String(risk).toLowerCase()} (${score}/100), not a statistical probability of fraud.`;
}

export function getFindings(documents, today = new Date(), claim = {}) {
  return getInvestigationReport(documents, today, claim).findings;
}

function hasValues(document) {
  return document && Object.values(document).some((value) => Boolean(value));
}

function formatDate(value) {
  const date = parseDate(value);
  return date ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(date) : (value || "Not confirmed");
}
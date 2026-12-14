import test from "node:test";
import assert from "node:assert/strict";
import { getDocumentStatus, getFindings, getInvestigationReport, parseDate } from "./validator.js";
import { extractDocumentFields, normalizeRegistration, toIsoDate } from "./ocr.js";

const today = new Date(2026, 11, 14);

test("parses valid ISO dates and rejects impossible dates", () => {
  assert.equal(parseDate("2026-12-14").getDate(), 14);
  assert.equal(parseDate("2026-02-30"), null);
});

test("reports expiry using the local calendar date", () => {
  assert.equal(
    getDocumentStatus({ validUntil: "2026-12-13" }, today).status,
    "expired",
  );
  assert.equal(
    getDocumentStatus({ validUntil: "2026-12-14" }, today).status,
    "current",
  );
  assert.equal(
    getDocumentStatus({ validUntil: "" }, today).status,
    "needs-review",
  );
  assert.equal(
    getDocumentStatus({ validFrom: "2026-12-15", validUntil: "2027-12-15" }, today).status,
    "not-started",
  );
});

test("does not report a clear review when no documents are supplied", () => {
  const findings = getFindings({}, today);
  assert.equal(findings.some((finding) => finding.severity === "clear"), false);
  assert.equal(findings.filter((finding) => finding.title.includes("not added")).length, 3);
});

test("normalizes registration formatting before comparing RC and insurance", () => {
  const findings = getFindings(
    {
      rc: { fileName: "rc.pdf", registration: "KA 03 AB 1234", validUntil: "2027-01-01" },
      insurance: {
        fileName: "policy.pdf",
        registration: "KA03AB1234",
        policyNumber: "P123",
        validFrom: "2026-01-01",
        validUntil: "2027-01-01",
      },
    },
    today,
  );
  assert.equal(findings.some((finding) => finding.title.includes("registration numbers do not match")), false);
});

test("flags differing vehicle registration and reversed policy dates", () => {
  const findings = getFindings(
    {
      rc: { fileName: "rc.pdf", registration: "KA03AB1234", owner: "A Person", validUntil: "2027-01-01" },
      licence: { fileName: "dl.pdf", licenceNumber: "DL123", holder: "Another Person", validUntil: "2027-01-01" },
      insurance: {
        fileName: "policy.pdf",
        registration: "KA03XY9999",
        policyNumber: "P123",
        validFrom: "2027-03-01",
        validUntil: "2027-02-01",
      },
    },
    today,
  );
  assert.equal(findings.some((finding) => finding.title.includes("registration numbers do not match")), true);
  assert.equal(findings.some((finding) => finding.title.includes("dates appear inconsistent") || finding.title.includes("Insurance dates appear inconsistent")), true);
  assert.equal(findings.some((finding) => finding.severity === "review" && (finding.title.includes("Names differ") || finding.title.includes("names differ") || finding.title.includes("Owner and policyholder"))), true);
});

test("extracts document fields using OCR", () => {
  const extractedFields = extractDocumentFields("rc", "Registration Number: KA 03 AB 1234\nRegistered Owner: A Person");
  assert.equal(extractedFields.registration, "KA03AB1234");
  assert.equal(extractedFields.owner, "A PERSON");
});

test("normalizes registration numbers", () => {
  assert.equal(normalizeRegistration("KA 03 AB 1234"), "KA03AB1234");
  assert.equal(normalizeRegistration("KA03AB1234"), "KA03AB1234");
});

test("converts dates to ISO format", () => {
  assert.equal(toIsoDate("2026-12-14"), "2026-12-14");
  assert.equal(toIsoDate("12/14/2026"), "2026-12-14");
});

test("normalizes Indian registration OCR spacing", () => {
  assert.equal(normalizeRegistration("KA 03 AB 1234"), "KA03AB1234");
  assert.equal(normalizeRegistration("DL-01-CX-0042"), "DL01CX0042");
});

test("normalizes common date formats", () => {
  assert.equal(toIsoDate("14/12/2026"), "2026-12-14");
  assert.equal(toIsoDate("2026-12-14"), "2026-12-14");
  assert.equal(toIsoDate("31/02/2026"), "");
});

test("extracts RC labels and normalizes fields", () => {
  const text = "REGISTRATION CERTIFICATE\nRegistration Number: KA03AB1234\nRegistered Owner: Asha Rao\nChassis No: MALCM123456789012\nEngine No: G12ABC3456\nDate of Registration: 12/05/2018\nValid Till: 11/05/2033";
  const fields = extractDocumentFields("rc", text);
  assert.equal(fields.registration, "KA03AB1234");
  assert.equal(fields.owner, "ASHA RAO");
  assert.equal(fields.chassis, "MALCM123456789012");
  assert.equal(fields.validUntil, "2033-05-11");
});

test("extracts insurance policy details", () => {
  const text = "POLICY NO: POL-123456\nInsurer: ABC General Insurance\nInsured Name: Asha Rao\nChassis No: MALCM123456789012\nEngine No: G12ABC3456\nPeriod of Insurance: 01/01/2026 to 31/12/2026\nPolicy Type: Comprehensive";
  const fields = extractDocumentFields("insurance", text);
  assert.equal(fields.policyNumber, "POL123456");
  assert.equal(fields.chassis, "MALCM123456789012");
  assert.equal(fields.validFrom, "2026-01-01");
  assert.equal(fields.validUntil, "2026-12-31");
});

test("investigation report flags vehicle mismatch and policy timeline", () => {
  const report = getInvestigationReport({
    rc: { fileName: "rc.pdf", registration: "KA03AB1234", chassis: "MALCM123456789012", engine: "G12ABC3456", owner: "Asha Rao", validUntil: "2033-05-11" },
    licence: { fileName: "dl.pdf", licenceNumber: "KA0123456789", holder: "Asha Rao", vehicleClass: "LMV", validUntil: "2028-01-01" },
    insurance: { fileName: "policy.pdf", registration: "KA03AB9999", chassis: "MALCM999999999999", engine: "G12ABC3456", policyholder: "Asha Rao", policyNumber: "POL123456", policyType: "Comprehensive", validFrom: "2026-01-01", validUntil: "2026-12-31" },
  }, today, { accidentDate: "2027-01-10", claimType: "Own-damage", declaredDriver: "Asha Rao" });

  assert.equal(report.findings.some((finding) => finding.title.includes("registration mismatch")), true);
  assert.equal(report.findings.some((finding) => finding.title.includes("Chassis number mismatch")), true);
  assert.equal(report.findings.some((finding) => finding.title.includes("after policy expiry")), true);
  assert.ok(report.score >= 51);
  assert.equal(report.risk, "High Risk");
});

test("OCR uncertainty is not counted as a risk penalty", () => {
  const report = getInvestigationReport({
    rc: { fileName: "rc.pdf", registrationConfidence: 45, registrationStatus: "uncertain" },
  }, today);
  assert.equal(report.score, 0);
  assert.equal(report.risk, "Low Risk");
  assert.equal(report.findings.some((finding) => finding.category === "ocr"), false);
});

test("detects own-damage coverage mismatch under third-party policy", () => {
  const report = getInvestigationReport({
    rc: { fileName: "rc.pdf", registration: "KA03AB1234", validUntil: "2033-01-01" },
    licence: { fileName: "dl.pdf", holder: "Asha Rao", validUntil: "2030-01-01" },
    insurance: { fileName: "policy.pdf", registration: "KA03AB1234", policyNumber: "P123456", policyType: "Third-party", validFrom: "2026-01-01", validUntil: "2027-01-01" },
  }, today, { claimType: "Own-damage" });
  assert.equal(report.findings.some((finding) => finding.title.includes("third-party-only policy")), true);
});

test("deduplicates risk penalties from one underlying category", () => {
  const report = getInvestigationReport({
    rc: { fileName: "rc.pdf", registration: "KA03AB1234", validUntil: "2033-01-01" },
    licence: { fileName: "dl.pdf", holder: "Asha Rao", validUntil: "2030-01-01" },
    insurance: { fileName: "policy.pdf", registration: "KA03XY9999", policyNumber: "P123456", validFrom: "2027-01-01", validUntil: "2027-01-01" },
  }, today, { accidentDate: "2027-06-01" });
  const registrationReasons = report.scoreReasons.filter((reason) => String(reason).toLowerCase().includes("registration"));
  assert.equal(registrationReasons.length, 1);
});

test("rejects letter-only OCR engine values and preserves valid RC engine", () => {
  const rc = extractDocumentFields("rc", "Reg. No: TN72AS0765\nChassis No: MD625DG3XD2K48886\nEngine No: 0G3KD2191451\nOwner Name: PECHIAMMAL A");
  const insurance = extractDocumentFields("insurance", "Insured Vehicle: UA07K5533\nEngine No: CUBIC\nPolicy Number: 18003091209\nCover From: 25/05/2023\nCover End: 24/04/2023");
  assert.equal(rc.registration, "TN72AS0765");
  assert.equal(rc.chassis, "MD625DG3XD2K48886");
  assert.equal(rc.engine, "0G3KD2191451");
  assert.equal(insurance.registration, "UA07K5533");
  assert.equal(insurance.engine ?? "", "");
  assert.equal(insurance.policyNumber, "18003091209");
});
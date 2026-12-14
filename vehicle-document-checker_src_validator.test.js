import test from "node:test";
import assert from "node:assert/strict";
import { getDocumentStatus, getFindings, parseDate } from "./validator.js";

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
  assert.equal(findings.some((finding) => finding.title.includes("dates appear inconsistent")), true);
  assert.equal(findings.some((finding) => finding.severity === "review" && finding.title.includes("Names differ")), true);
});
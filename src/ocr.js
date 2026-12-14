const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function preprocessCanvas(source, mode = "enhanced") {
  const sourceWidth = source.naturalWidth || source.videoWidth || source.width;
  const sourceHeight = source.naturalHeight || source.videoHeight || source.height;
  const scale = Math.min(3, Math.max(1.5, 1600 / Math.min(sourceWidth, sourceHeight)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sourceWidth * scale);
  canvas.height = Math.round(sourceHeight * scale);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, canvas.width, canvas.height);

  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  let min = 255;
  let max = 0;
  const gray = new Uint8ClampedArray(canvas.width * canvas.height);

  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const value = Math.round(data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
    gray[p] = value;
    min = Math.min(min, value);
    max = Math.max(max, value);
  }

  const range = Math.max(1, max - min);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    let value = mode === "gray"
      ? gray[p]
      : Math.round(((gray[p] - min) * 255) / range);

    if (mode === "threshold") {
      let sum = 0;
      const radius = 12;
      for (let dy = -radius; dy <= radius; dy += 6) {
        const y = Math.max(0, Math.min(canvas.height - 1, Math.floor(p / canvas.width) + dy));
        for (let dx = -radius; dx <= radius; dx += 6) {
          const x = Math.max(0, Math.min(canvas.width - 1, (p % canvas.width) + dx));
          sum += gray[y * canvas.width + x];
        }
      }
      const localAverage = sum / 25;
      value = gray[p] < localAverage - 12 ? 0 : 255;
    }

    data[i] = data[i + 1] = data[i + 2] = value;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

export async function createImageCanvas(file) {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    bitmap.close();
    return canvas;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Unable to decode image"));
      element.src = objectUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext("2d").drawImage(image, 0, 0);
    return canvas;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function normalizeRegistration(value = "") {
  return String(value).toUpperCase()
    .replace(/[|]/g, "I")
    .replace(/[^A-Z0-9]/g, "")
    .replace(/([A-Z]{2})(O)(?=\d)/g, "$1D");
}

export function normalizeChassis(value = "") {
  return normalizeAlphanumeric(value).replace(/[O]/g, "0");
}

export function normalizeEngine(value = "") {
  return normalizeAlphanumeric(value);
}

export function normalizeAlphanumeric(value = "") {
  return String(value).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function normalizeName(value = "") {
  return String(value).toUpperCase()
    .replace(/[^A-Z ]/g, " ")
    .replace(/\b(SMT|SRI|MR|MRS|MISS|SHRI)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizePolicy(value = "") {
  return normalizeAlphanumeric(value).replace(/^POLICY(?:NO|NUMBER)?/, "");
}

export function toIsoDate(value = "") {
  const text = String(value).trim()
    .replace(/\bJAN(?:UARY)?\b/i, "01")
    .replace(/\bFEB(?:RUARY)?\b/i, "02")
    .replace(/\bMAR(?:CH)?\b/i, "03")
    .replace(/\bAPR(?:IL)?\b/i, "04")
    .replace(/\bMAY\b/i, "05")
    .replace(/\bJUN(?:E)?\b/i, "06")
    .replace(/\bJUL(?:Y)?\b/i, "07")
    .replace(/\bAUG(?:UST)?\b/i, "08")
    .replace(/\bSEP(?:TEMBER)?\b/i, "09")
    .replace(/\bOCT(?:OBER)?\b/i, "10")
    .replace(/\bNOV(?:EMBER)?\b/i, "11")
    .replace(/\bDEC(?:EMBER)?\b/i, "12");

  let year;
  let month;
  let day;
  let match = text.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (match) {
    [, year, month, day] = match;
  } else {
    match = text.match(/(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})/);
    if (match) {
      let [, first, second, yearValue] = match;
      if (Number(second) > 12 && Number(first) <= 12) {
        month = first;
        day = second;
        year = yearValue;
      } else if (Number(first) > 12) {
        day = first;
        month = second;
        year = yearValue;
      } else {
        day = first;
        month = second;
        year = yearValue;
      }
    }
  }
  if (!year) return "";
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (date.getFullYear() !== Number(year) || date.getMonth() !== Number(month) - 1 || date.getDate() !== Number(day)) return "";
  return `${year.padStart(4, "0")}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function findLabelValue(normalizedText, labels, valuePattern) {
  for (const label of labels) {
    const expression = new RegExp(label.source + "[^\\n]{0,80}?([A-Z0-9 /.-]{3,60})", "i");
    const match = normalizedText.match(expression);
    if (match) {
      const candidate = match[1]?.match(valuePattern)?.[0];
      if (candidate) return candidate.trim();
    }
  }
  return "";
}

function findLineValue(normalizedText, labelPattern, valuePattern) {
  const lines = String(normalizedText).replace(/\r/g, "\n").split("\n").map((line) => line.trim()).filter(Boolean);
  for (let index = 0; index < lines.length; index += 1) {
    if (!labelPattern.test(lines[index])) continue;
    const labelMatch = lines[index].match(labelPattern);
    const remainder = lines[index].slice(labelMatch ? labelMatch.index + labelMatch[0].length : 0)
      .replace(/^\s*[:=-]?\s*/, "");
    const candidates = [remainder, index + 1 < lines.length ? lines[index + 1] : ""];
    for (const candidate of candidates) {
      const match = candidate.match(valuePattern);
      if (match) return match[0].replace(/\s+/g, " ").trim();
    }
  }
  return "";
}

function findLineValueStrict(normalizedText, labelPattern, valuePattern) {
  const lines = String(normalizedText).replace(/\r/g, "\n").split("\n").map((line) => line.trim()).filter(Boolean);
  for (const line of lines) {
    if (!labelPattern.test(line)) continue;
    const labelMatch = line.match(labelPattern);
    const remainder = line.slice(labelMatch ? labelMatch.index + labelMatch[0].length : 0)
      .replace(/^\s*[:=-]?\s*/, "")
      .trim();
    const match = remainder.match(valuePattern);
    if (match) return match[0].replace(/\s+/g, " ").trim();
  }
  return "";
}

function findLabeledDate(normalizedText, labelPattern) {
  const lines = String(normalizedText).replace(/\r/g, "\n").split("\n").map((line) => line.trim()).filter(Boolean);
  for (let index = 0; index < lines.length; index += 1) {
    if (!labelPattern.test(lines[index])) continue;
    const candidates = [lines[index], index + 1 < lines.length ? lines[index + 1] : ""];
    for (const candidate of candidates) {
      const match = candidate.match(/(\d{1,2}[\/-]\d{1,2}[\/-]\d{4}|\d{4}[\/-]\d{1,2}[\/-]\d{1,2}|\d{1,2}\s+(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\s+\d{4})/i);
      if (match) return match[1];
    }
  }
  return "";
}

export function extractDocumentFields(type, text) {
  const normalized = String(text).replace(/\r/g, "\n").replace(/[ \t]+/g, " ");
  const compact = normalized.toUpperCase();
  const result = {};

  const registrationCandidates = [...compact.matchAll(/\b[A-Z]{2}[\s-]*[0-9]{1,2}[\s-]*[A-Z]{1,3}[\s-]*[0-9]{3,4}\b/g)]
    .map((match) => normalizeRegistration(match[0]))
    .filter((value) => /^[A-Z]{2}\d{1,2}[A-Z]{1,3}\d{3,4}$/.test(value));
  if (registrationCandidates.length) {
    result.registration = { rawValue: registrationCandidates[0], normalizedValue: normalizeRegistration(registrationCandidates[0]), confidence: 82, status: "extracted", validationStatus: "needs-review" };
  }

  if (type === "rc") {
    const owner = findLineValue(normalized, /registered\s*owner|owner(?:'s)?\s*name|name\s*of\s*owner/i, /[A-Z][A-Z .]{3,45}/i)
      || findName(normalized, /(?:registered\s*owner|owner(?:'s)?\s*name|name\s*of\s*owner)/i);
    const chassis = findLineValueStrict(compact, /chassis\s*(?:no|number|#)?/i, /[A-Z0-9]{11,18}/g)
      || findLabelValue(compact, [/chassis\s*(?:no|number|#)?/i, /chassis/], /[A-Z0-9]{12,18}/g);
    const engine = findLineValueStrict(compact, /engine\s*(?:no|number|#)?/i, /(?=[A-Z0-9]{5,20}\b)(?=[A-Z0-9]*[0-9])[A-Z0-9]+/g)
      || findLabelValue(compact, [/engine\s*(?:no|number|#)?/i, /motor\s*(?:no|number)?/i], /(?=[A-Z0-9]{5,20}\b)(?=[A-Z0-9]*[0-9])[A-Z0-9]+/g);
    const makeModel = findLineValue(compact, /maker'?s?\s*(?:name)?|model|make/i, /[A-Z][A-Z0-9 .-]{2,35}/g);
    const classValue = findLineValue(compact, /vehicle\s*class|class\s*of\s*vehicle/i, /[A-Z][A-Z0-9 /-]{2,30}/g);
    const registrationDate = findLabeledDate(compact, /date\s*of\s*registration|registration\s*date/i);
    const validUntil = findLabeledDate(compact, /valid\s*(?:till|upto|until)|tax\s*valid|fitness\s*(?:upto|valid)/i);
    assignText(result, "owner", owner);
    assignText(result, "chassis", chassis, true);
    assignText(result, "engine", engine, true);
    assignText(result, "makeModel", makeModel);
    assignText(result, "vehicleClass", classValue);
    assignDate(result, "registrationDate", registrationDate);
    assignDate(result, "validUntil", validUntil);
  }

  if (type === "licence") {
    const licenceNumber = findLineValue(compact, /licence\s*(?:no|number)|dl\s*(?:no|number)|driving\s*licence/i, /[A-Z]{2}[0-9]{2}[A-Z0-9 /-]{5,18}/g)
      || findLabelValue(compact, [/licence\s*(?:no|number)|dl\s*(?:no|number)|driving\s*licence/i], /[A-Z]{2}[0-9]{2}[A-Z0-9 /-]{5,18}/g);
    const holder = findLineValue(normalized, /^name\s*|holder|name of/i, /[A-Z][A-Z .]{3,45}/i)
      || findName(normalized, /(?:name|holder)/i);
    const dob = findLabeledDate(compact, /date\s*of\s*birth|dob/i);
    const issue = findLabeledDate(compact, /date\s*of\s*issue|issued\s*(?:on|date)/i);
    const validUntil = findLabeledDate(compact, /valid\s*(?:till|upto|until)|ntv|validity/i);
    const vehicleClass = findLineValue(compact, /class\s*of\s*vehicle|vehicle\s*class|cov/i, /[A-Z][A-Z0-9 /-]{1,25}/g);
    assignText(result, "licenceNumber", licenceNumber, true);
    assignText(result, "holder", holder);
    assignDate(result, "dob", dob);
    assignDate(result, "issueDate", issue);
    assignDate(result, "validUntil", validUntil);
    assignText(result, "vehicleClass", vehicleClass);
  }

  if (type === "insurance") {
    const policyNumberFallback = compact.match(/\b(?:POLICY|POL)?[- ]?[A-Z]*[- ]?[0-9]{6,}\b/)?.[0] ?? "";
    const policyNumber = findLineValue(compact, /policy\s*(?:no|number)|policy\s*no\.?/i, /[A-Z0-9][A-Z0-9/-]{4,25}/g)
      || findLabelValue(compact, [/policy\s*(?:no|number)|policy\s*no\.?/i], /[A-Z0-9][A-Z0-9/-]{4,25}/g)
      || policyNumberFallback;
    const insurer = findLineValue(compact, /insurer|insurance\s*(?:company|company name)/i, /[A-Z][A-Z0-9 &.-]{2,50}/g);
    const policyholder = findLineValue(normalized, /policyholder|insured(?:'s)?\s*name|name\s*of\s*insured/i, /[A-Z][A-Z .,&()/]{3,80}/i)
      || findName(normalized, /(?:policyholder|insured(?:'s)?\s*name|name\s*of\s*insured)/i);
    const chassis = findLineValueStrict(compact, /chassis\s*(?:no|number|#)?/i, /(?=[A-Z0-9]{11,18}\b)(?=[A-Z0-9]*[0-9])[A-Z0-9]+/g);
    const engine = findLineValueStrict(compact, /engine\s*(?:no|number|#)?/i, /(?=[A-Z0-9]{5,20}\b)(?=[A-Z0-9]*[0-9])[A-Z0-9]+/g);
    const makeModel = findLineValue(compact, /model|make/i, /[A-Z][A-Z0-9 .-]{2,35}/g);
    const policyType = findLineValue(compact, /policy\s*type|cover\s*type|package|third[ .-]*party|comprehensive/i, /COMPREHENSIVE|THIRD[ -]*PARTY|PACKAGE|OWN DAMAGE|COVER NOTE/i);
    const periodDates = findDatesAfter(compact, /period\s*of\s*insurance/i);
    const validFrom = periodDates.length ? periodDates[0] : findLabeledDate(compact, /valid\s*from|effective\s*(?:from|date)|commencement/i);
    const validUntil = periodDates.length > 1 ? periodDates.at(-1) : findLabeledDate(compact, /valid\s*(?:till|upto|until)|expiry|expiration|cover\s*ends/i);
    assignText(result, "policyNumber", policyNumber, true);
    assignText(result, "insurer", insurer);
    assignText(result, "policyholder", policyholder);
    assignText(result, "chassis", chassis, true);
    assignText(result, "engine", engine, true);
    assignText(result, "makeModel", makeModel);
    assignText(result, "policyType", policyType);
    assignDate(result, "validFrom", validFrom);
    assignDate(result, "validUntil", validUntil);
  }

  for (const [key, field] of Object.entries(result)) {
    if (field.normalizedValue) {
      result[key].normalizedValue = field.normalizedValue;
    }
  }
  return flattenExtractedFields(result);
}

function flattenExtractedFields(result) {
  const flattened = {};
  for (const [key, field] of Object.entries(result)) {
    flattened[key] = field.normalizedValue || "";
    flattened[`${key}Raw`] = field.rawValue || "";
    flattened[`${key}Confidence`] = field.confidence || 0;
    flattened[`${key}Status`] = field.status || "missing";
    flattened[`${key}ValidationStatus`] = field.validationStatus || "missing";
  }
  return flattened;
}

function assignText(result, key, raw, alphanumeric = false) {
  if (!raw) return;
  const normalized = alphanumeric
    ? normalizeAlphanumeric(raw)
    : key === "owner" || key === "holder" || key === "policyholder"
      ? normalizeName(raw)
      : raw.trim();
  result[key] = {
    rawValue: raw.trim(), normalizedValue: normalized,
    confidence: 76, status: "extracted", validationStatus: "needs-review",
  };
}

function assignDate(result, key, raw) {
  if (!raw) return;
  const normalized = toIsoDate(raw);
  result[key] = {
    rawValue: raw, normalizedValue: normalized,
    confidence: normalized ? 82 : 35,
    status: normalized ? "extracted" : "uncertain",
    validationStatus: normalized ? "needs-review" : "invalid",
  };
}

function findName(text, labelExpression) {
  const match = text.match(new RegExp(labelExpression.source + "\\s*[:=-]?\\s*([A-Z][A-Za-z .]{2,45})", "i"));
  if (!match) return "";
  return match[1].split(/\n/)[0].replace(/\b(DOB|DATE|VALID|LICENCE|DL)\b.*$/i, "").trim();
}

function findDateAfter(text, labelExpression) {
  const labelMatch = text.match(labelExpression);
  if (!labelMatch) return "";
  const tail = text.slice(labelMatch.index + labelMatch[0].length, labelMatch.index + labelMatch[0].length + 180);
  const match = tail.match(/(\d{1,2}[\/-]\d{1,2}[\/-]\d{4}|\d{4}[\/-]\d{1,2}[\/-]\d{1,2}|\d{1,2}\s+(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\s+\d{4})/i);
  return match?.[1] ?? "";
}

function findDatesAfter(text, labelExpression) {
  const labelMatch = text.match(labelExpression);
  if (!labelMatch) return [];
  const tail = text.slice(labelMatch.index + labelMatch[0].length, labelMatch.index + labelMatch[0].length + 180);
  return [...tail.matchAll(/(\d{1,2}[\/-]\d{1,2}[\/-]\d{4}|\d{4}[\/-]\d{1,2}[\/-]\d{1,2}|\d{1,2}\s+(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\s+\d{4})/gi)].map((match) => match[1]);
}

export function fieldConflictStatus(raw, normalized) {
  if (!raw) return "missing";
  if (!normalized) return "invalid";
  return normalizeAlphanumeric(raw) === normalizeAlphanumeric(normalized) ? "verified" : "needs-review";
}

export const ocrDateUtils = { toIsoDate, ISO_DATE };
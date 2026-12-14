import "./styles.css";
import { createWorker } from "tesseract.js";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.mjs?url";
import { documentTypes, getDocumentStatus, getInvestigationReport } from "./validator.js";
import { createImageCanvas, extractDocumentFields, preprocessCanvas } from "./ocr.js";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const state = {
  documents: {
    rc: {},
    licence: {},
    insurance: {},
  },
  claim: {},
  processing: new Set(),
};

const icons = {
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 19 6v5c0 4.7-3 8-7 10-4-2-7-5.3-7-10V6l7-3Z"/><path d="m9 12 2 2 4-4"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10"/></svg>',
  file: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></svg>',
};

document.querySelector("#app").innerHTML = `
  <header class="topbar">
    <a class="brand" href="#" aria-label="ClearDrive home">
      <span class="brand-mark">${icons.shield}</span>
      <span>cleardrive<span class="brand-dot">.</span></span>
    </a>
    <div class="topbar-right">
      <span class="privacy-pill"><span class="privacy-dot"></span> Private by design</span>
      <button class="help-button" type="button" aria-label="About this review">?</button>
    </div>
  </header>

  <main>
    <section class="intro">
      <div class="eyebrow"><span class="eyebrow-line"></span> MOTOR CLAIMS · INDIA</div>
      <h1>A clearer view of<br /><span>every claim.</span></h1>
      <p class="intro-copy">Check the documents. Catch the details. Review your RC, driving licence, and insurance in one place.</p>
      <div class="stepper" aria-label="Review steps">
        <div class="step active"><span class="step-number">01</span><span>Documents</span></div>
        <span class="step-line"></span>
        <div class="step"><span class="step-number">02</span><span>Review</span></div>
        <span class="step-line"></span>
        <div class="step"><span class="step-number">03</span><span>Findings</span></div>
      </div>
    </section>

    <section class="workspace" aria-labelledby="upload-heading">
      <div class="section-heading">
        <div>
          <div class="section-kicker">01 / DOCUMENT SET</div>
          <h2 id="upload-heading">Start with your documents</h2>
        </div>
        <span class="required-note"><span class="required-star">*</span> Required for a complete review</span>
      </div>

      <div class="document-grid" id="document-grid"></div>

      <div class="privacy-note">
        <span class="privacy-icon">${icons.shield}</span>
        <div><strong>Your documents stay yours.</strong><span>Files stay in this browser; OCR engine assets may be downloaded, but document contents aren't uploaded or saved.</span></div>
        <span class="privacy-lock">LOCAL PROCESSING</span>
      </div>

      <div class="actions-row">
        <span class="file-hint">PDF, JPG or PNG <span>·</span> up to 15 MB each</span>
        <button class="primary-button" id="review-button" type="button">
          Review documents <span class="button-arrow">${icons.arrow}</span>
        </button>
      </div>

      <section class="results" id="results" hidden aria-live="polite">
        <div class="results-heading">
          <div><div class="section-kicker">03 / REVIEW SUMMARY</div><h2>What we found</h2></div>
          <span class="review-tag">Human review required</span>
        </div>
        <div class="summary-grid" id="summary-grid"></div>
        <div class="findings-list" id="findings-list"></div>
        <div class="claim-context" id="claim-context">
          <label>Accident date<input id="accident-date" type="date" /></label>
          <label>Declared driver<input id="declared-driver" type="text" placeholder="Name on claim" /></label>
          <label>Claim type<select id="claim-type"><option value="">Not specified</option><option>Own-damage</option><option>Third-party</option><option>Comprehensive damage</option></select></label>
        </div>
        <div class="risk-summary" id="risk-summary"></div>
        <p class="disclaimer">This is an automated document review, not a fraud determination or official verification. Confirm all details with the original documents and relevant authorities.</p>
      </section>
    </section>

    <footer class="page-footer">
      <span>ClearDrive <span class="footer-divider">/</span> Document review prototype</span>
      <span>Not an official government or insurer service</span>
    </footer>
  </main>
`;

const documentGrid = document.querySelector("#document-grid");
const resultsSection = document.querySelector("#results");

for (const [type, config] of Object.entries(documentTypes)) {
  const card = document.createElement("article");
  card.className = "document-card";
  card.dataset.type = type;
  card.innerHTML = `
    <div class="card-top">
      <span class="document-icon">${icons.file}</span>
      <span class="card-status" id="${type}-status">NOT ADDED</span>
    </div>
    <div class="card-copy">
      <span class="card-index">${String(Object.keys(documentTypes).indexOf(type) + 1).padStart(2, "0")}</span>
      <h3>${config.label}</h3>
      <p>${getDocumentDescription(type)}</p>
    </div>
    <label class="upload-zone" for="${type}-file" id="${type}-drop">
      <input id="${type}-file" type="file" accept="image/*,.pdf,application/pdf" aria-label="Upload ${config.label}" />
      <span class="upload-glyph">+</span>
      <span class="upload-title">Choose a file <span>or drop it here</span></span>
      <span class="upload-format">IMAGE OR PDF</span>
    </label>
    <div class="file-info" id="${type}-file-info" hidden></div>
    <div class="field-list" id="${type}-fields"></div>
    <div class="ocr-error" id="${type}-error" role="alert" hidden></div>
  `;
  documentGrid.append(card);
  bindUpload(type);
}

document.querySelector("#review-button").addEventListener("click", () => renderResults());
document.querySelector(".help-button").addEventListener("click", () => {
  window.alert("ClearDrive compares details you provide and checks validity dates. It does not confirm authenticity or check official databases. Review every OCR field against the original.");
});
document.querySelector("#accident-date").addEventListener("change", (event) => {
  state.claim.accidentDate = event.target.value;
  renderResultsIfVisible();
});
document.querySelector("#declared-driver").addEventListener("input", (event) => {
  state.claim.declaredDriver = event.target.value;
  renderResultsIfVisible();
});
document.querySelector("#claim-type").addEventListener("change", (event) => {
  state.claim.claimType = event.target.value;
  renderResultsIfVisible();
});

function getDocumentDescription(type) {
  return {
    rc: "Registration details & validity",
    licence: "Driver identity & validity",
    insurance: "Policy details & cover dates",
  }[type];
}

function bindUpload(type) {
  const input = document.querySelector(`#${type}-file`);
  const dropZone = document.querySelector(`#${type}-drop`);
  input.addEventListener("change", () => {
    if (input.files?.[0]) processFile(type, input.files[0]);
  });
  for (const eventName of ["dragenter", "dragover"]) {
    dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropZone.classList.add("dragging");
    });
  }
  for (const eventName of ["dragleave", "drop"]) {
    dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropZone.classList.remove("dragging");
    });
  }
  dropZone.addEventListener("drop", (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (file) processFile(type, file);
  });
}

async function processFile(type, file) {
  const error = document.querySelector(`#${type}-error`);
  error.hidden = true;
  if (!isSupportedFile(file)) {
    showError(type, "Choose an image or PDF file no larger than 15 MB.");
    return;
  }
  if (state.processing.has(type)) return;
  state.processing.add(type);
  state.documents[type] = { fileName: file.name, size: file.size };
  updateCard(type, "processing");
  document.querySelector(`#${type}-file-info`).hidden = false;
  document.querySelector(`#${type}-file-info`).textContent = `Reading ${file.name}…`;
  clearFields(type);
  let worker;
  try {
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    const sourcePages = isPdf ? await renderPdfPages(file) : null;
    let combinedText = isPdf ? sourcePages.text : "";
    let confidenceTotal = 0;

    if (isPdf && combinedText.trim().length >= 40) {
      document.querySelector(`#${type}-file-info`).textContent = `Reading embedded text from ${file.name}…`;
      const extracted = extractDocumentFields(type, combinedText);
      state.documents[type] = {
        ...state.documents[type],
        ...extracted,
        confidence: 100,
        extractionSource: "PDF text",
      };
      renderFields(type);
      updateCard(type, "complete");
      document.querySelector(`#${type}-file-info`).textContent =
        `${file.name} · PDF text extracted`;
    } else {
      const images = isPdf ? sourcePages.canvases : [await createImageCanvas(file)];
      worker = await Promise.race([
        createWorker("eng"),
        new Promise((_, reject) => setTimeout(() => reject(new Error("OCR engine startup timed out")), 60000)),
      ]);
      await worker.setParameters({
        tessedit_pageseg_mode: "6",
        preserve_interword_spaces: "1",
        user_defined_dpi: "300",
      });

      for (let index = 0; index < images.length; index += 1) {
        document.querySelector(`#${type}-file-info`).textContent =
          `Reading page ${index + 1} of ${images.length}…`;

        const variant = preprocessCanvas(images[index], "enhanced");
        let recognition;
        try {
          recognition = await Promise.race([
            worker.recognize(variant),
            new Promise((_, reject) => setTimeout(() => reject(new Error("OCR timed out")), 45000)),
          ]);
        } catch (error) {
          console.warn("OCR variant timed out", error);
          recognition = { data: { text: "", confidence: 0 } };
        }

        combinedText += `\n${recognition.data.text}`;
        confidenceTotal += recognition.data.confidence || 0;
      }

      const extracted = extractDocumentFields(type, combinedText);
      state.documents[type] = {
        ...state.documents[type],
        ...extracted,
        confidence: Math.round(confidenceTotal / Math.max(1, images.length)),
        extractionSource: "OCR",
      };
      renderFields(type);
      updateCard(type, "complete");
      document.querySelector(`#${type}-file-info`).textContent =
        `${file.name} · OCR ${state.documents[type].confidence}% confidence`;
    }
  } catch (cause) {
    console.error("Document OCR failed", cause);
    state.documents[type] = { fileName: file.name, size: file.size };
    renderFields(type);
    updateCard(type, "review");
    document.querySelector(`#${type}-file-info`).textContent = file.name;
    showError(type, "We couldn't read this file. You can enter the details below, or try a clearer image.");
  } finally {
    try {
      if (worker) await worker.terminate();
    } finally {
      state.processing.delete(type);
    }
  }
}

function isSupportedFile(file) {
  return (file.type.startsWith("image/") || file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) &&
    file.size <= 15 * 1024 * 1024;
}

async function renderPdfPages(file) {
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  if (pdf.numPages > 10) throw new Error("PDF exceeds the 10-page limit.");
  const canvases = [];
  let text = "";
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const textContent = await page.getTextContent();
    const lines = new Map();
    for (const item of textContent.items) {
      if (!item.str?.trim()) continue;
      const y = Math.round((item.transform?.[5] ?? 0) / 4) * 4;
      if (!lines.has(y)) lines.set(y, []);
      lines.get(y).push(item);
    }
    const orderedLines = [...lines.entries()].sort((a, b) => b[0] - a[0]);
    text += `\n${orderedLines.map(([, items]) => items
      .sort((a, b) => (a.transform?.[4] ?? 0) - (b.transform?.[4] ?? 0))
      .map((item) => item.str)
      .join(" ")).join("\n")}`;
    const viewport = page.getViewport({ scale: 2.2 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    canvases.push(canvas);
  }
  return { canvases, text };
}

function renderFields(type) {
  const container = document.querySelector(`#${type}-fields`);
  container.replaceChildren();
  for (const field of documentTypes[type].fields) {
    const wrapper = document.createElement("label");
    wrapper.className = "data-field";
    wrapper.innerHTML = `<span>${field.label}</span><input type="${field.type}" name="${field.key}" autocomplete="off" />`;
    const input = wrapper.querySelector("input");
    input.value = state.documents[type][field.key] ?? "";
    const raw = state.documents[type][`${field.key}Raw`];
    const confidence = state.documents[type][`${field.key}Confidence`];
    const status = state.documents[type][`${field.key}Status`];
    if (raw || confidence) {
      const meta = document.createElement("small");
      meta.className = "field-meta";
      meta.textContent = `${status === "uncertain" ? "Needs review" : "OCR"}${confidence ? ` · ${confidence}%` : ""}${raw ? ` · Raw: ${raw}` : ""}`;
      wrapper.append(meta);
    }
    input.addEventListener("input", () => {
      state.documents[type][field.key] = input.value;
      state.documents[type][`${field.key}Status`] = "manually-corrected";
      state.documents[type][`${field.key}ValidationStatus`] = "manual-review";
      renderResultsIfVisible();
    });
    container.append(wrapper);
  }
}

function clearFields(type) {
  document.querySelector(`#${type}-fields`).replaceChildren();
}

function updateCard(type, status) {
  const card = document.querySelector(`[data-type="${type}"]`);
  const badge = document.querySelector(`#${type}-status`);
  card.dataset.state = status;
  badge.textContent = {
    processing: "READING",
    complete: "OCR READY",
    review: "REVIEW",
  }[status] ?? "NOT ADDED";
}

function showError(type, message) {
  const error = document.querySelector(`#${type}-error`);
  error.textContent = message;
  error.hidden = false;
}

function renderResults(shouldScroll = true) {
  resultsSection.hidden = false;
  const report = getInvestigationReport(state.documents, new Date(), state.claim);
  renderSummary();
  renderRisk(report);
  document.querySelector("#findings-list").innerHTML = report.findings.map((finding) => `
    <article class="finding ${finding.severity}">
      <span class="finding-marker">${finding.severity === "clear" ? icons.check : "!"}</span>
      <div>
        <h3>${escapeHtml(finding.title)}</h3>
        <p>${escapeHtml(finding.detail || "")}</p>
        ${finding.field ? `<div class="finding-evidence"><strong>Field:</strong> ${escapeHtml(finding.field)}${finding.left || finding.right ? `<br><strong>Compared:</strong> ${escapeHtml(finding.left || "Not confirmed")} vs ${escapeHtml(finding.right || "Not confirmed")}` : ""}${finding.expected ? `<br><strong>Expected:</strong> ${escapeHtml(finding.expected)}` : ""}${finding.actual ? `<br><strong>Actual:</strong> ${escapeHtml(finding.actual)}` : ""}${finding.reason ? `<br><strong>Reason:</strong> ${escapeHtml(finding.reason)}` : ""}${finding.action ? `<br><strong>Action:</strong> ${escapeHtml(finding.action)}` : ""}</div>` : ""}
      </div>
      <span class="finding-kind">${finding.severity === "alert" ? "CHECK" : finding.severity === "clear" ? "READY" : "REVIEW"}</span>
    </article>
  `).join("");
  if (shouldScroll) resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderRisk(report) {
  document.querySelector("#risk-summary").innerHTML = `
    <div class="risk-score"><span>Investigation risk</span><strong>${report.score}</strong><small>/100 · ${escapeHtml(report.risk)}</small></div>
    <div class="agent-analysis"><strong>Investigation agent</strong><p>${escapeHtml(report.agentAnalysis)}</p>
      ${report.scoreReasons.length ? `<small>Score reasons: ${report.scoreReasons.map(escapeHtml).join(" · ")}</small>` : `<small>No evidence-supported score penalties applied.</small>`}
    </div>`;
}

function renderResultsIfVisible() {
  if (!resultsSection.hidden) renderResults(false);
}

function renderSummary() {
  document.querySelector("#summary-grid").innerHTML = Object.entries(documentTypes).map(([type, config]) => {
    const document = state.documents[type];
    const status = getDocumentStatus(document);
    const title = status.status === "current" ? status.label
      : status.status === "expired" ? status.label
      : status.status === "not-started" ? status.label
      : document.fileName ? "Date to confirm" : "Not added";
    return `<div class="summary-card">
      <span>${config.shortLabel}</span>
      <strong>${escapeHtml(title)}</strong>
      <small>${escapeHtml(document.fileName ?? "Add a document to check")}</small>
    </div>`;
  }).join("");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}
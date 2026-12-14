# ClearDrive

ClearDrive is a browser-based document review prototype for Indian motor claims. Add a registration certificate, driving licence, and insurance document to extract fields, review OCR output, and check dates and consistency.

## Run locally

```sh
npm install
npm run dev
```

OCR and comparison run in the browser. Uploaded documents are not sent to an application server or saved by this app. Tesseract.js may download its OCR engine and English language model when needed; document contents remain in the browser. This prototype does not verify documents with government or insurer databases and cannot determine fraud; findings are prompts for human review.

Supported input: common image files and PDFs. OCR output should be checked and corrected before relying on findings.
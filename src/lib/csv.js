// Turns the data of survey_export() into CSV that opens correctly in Excel and Google Sheets.

// Text that starts with = + - @ would run as a formula in a spreadsheet.
function cell(v) {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function surveyToCsv(exp) {
  const qs = exp.questions;
  const header = ["response_id", "submitted_at", ...qs.map((q, i) => `Q${i + 1}: ${q.text}`)];
  const rows = exp.rows.map((r) => [
    r.id,
    r.created_at,
    ...qs.map((q) => {
      const a = r.answers[q.id];
      if (a == null) return "";
      return Array.isArray(a) ? a.join("; ") : a;
    }),
  ]);
  // The BOM makes Excel read the file as UTF-8, so Russian and Kazakh letters survive.
  return "﻿" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

export function downloadText(filename, text, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function fileSafe(name) {
  return String(name).replace(/[^\p{L}\p{N} ._-]+/gu, "").trim().replace(/\s+/g, "-").slice(0, 60) || "survey";
}

// Survey structure. Only ids and canonical values live here.
// Texts are in src/i18n/*.js. Canonical (English) option values are what gets saved to the sheet,
// so answers from all languages can be analysed together.

export const SECTIONS = [
  { id: "A", questions: ["Q1", "Q2", "Q3", "Q4"] },
  { id: "B", questions: ["Q5", "Q6", "Q7", "Q8", "Q9"] },
  { id: "C", questions: ["Q10", "Q11"] },
];

export const DEMOGRAPHICS = [
  { id: "age", options: ["18-20", "21-23", "24-26", "27+"] },
  { id: "gender", options: ["Female", "Male", "Other", "Prefer not to say"] },
  { id: "region", options: ["Urban area", "Rural area"] },
  { id: "education", options: ["Secondary", "Currently in university", "Bachelor's", "Master's or higher"] },
  { id: "news", options: ["TV", "Social media", "News websites", "Friends and family", "Other"] },
];

export const LANGS = [
  { id: "en", short: "EN", name: "English" },
  { id: "ru", short: "RU", name: "Русский" },
  { id: "kk", short: "KZ", name: "Қазақша" },
];

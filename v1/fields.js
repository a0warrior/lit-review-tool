// fields.js
//
// This file is the single place that defines what the tool records.
// The entry form, the detail view, the table view, search, and CSV export
// are all generated from FIELD_GROUPS below.
//
// To revise the tool (for example, to make v2), edit this file:
// add, remove, rename or reorder fields, and everything else follows.
//
// Field options:
//   key          the name the value is stored under in the database
//   label        what the person sees
//   type         text | textarea | number | url | date | select | tags | priority | checkbox
//   required     true if the form should not save without it
//   options      the choices for a select field
//   hint         small helper text under the input
//   placeholder  grey example text inside the input
//   hideInDetail true if the detail view already shows this field elsewhere
//   shortLabel   a shorter name for the table's column heading (optional)

export const TOOL_VERSION_LABEL = "Version 1, original design";

export const PUBLICATION_TYPES = [
  "Journal article",
  "Book chapter",
  "Book",
  "Conference paper",
  "Report",
  "Thesis or dissertation",
  "Website",
  "Other",
];

export const DATA_TYPES = [
  "Quantitative",
  "Qualitative",
  "Mixed methods",
  "Not applicable (theoretical)",
  "Other",
];

export const PRIORITY_LABELS = {
  1: "1 - Skim later",
  2: "2 - Background",
  3: "3 - Useful",
  4: "4 - Important",
  5: "5 - Essential",
};

export const FIELD_GROUPS = [
  {
    id: "citation",
    title: "Citation",
    fields: [
      { key: "authors", label: "Author(s)", type: "text", required: true, placeholder: "Last, F., Last, F." },
      { key: "year", label: "Year", type: "number" },
      { key: "title", label: "Title", type: "text", required: true, hideInDetail: true },
      { key: "publication", label: "Publication / journal", type: "text" },
      { key: "publicationType", label: "Publication type", type: "select", options: PUBLICATION_TYPES },
      { key: "url", label: "URL", type: "url", placeholder: "https://" },
      { key: "dateAccessed", label: "Date accessed", type: "date" },
    ],
  },
  {
    id: "topic",
    title: "Topic and framing",
    fields: [
      { key: "topic", label: "Topic / subject", type: "text" },
      { key: "researchQuestions", label: "Research question(s)", type: "textarea" },
      { key: "theoreticalFramework", label: "Theoretical framework", type: "textarea" },
      { key: "keyConcepts", label: "Key concepts", type: "textarea" },
    ],
  },
  {
    id: "methods",
    title: "Methods",
    fields: [
      { key: "methodology", label: "Methodology", type: "textarea" },
      { key: "dataType", label: "Data type", type: "select", options: DATA_TYPES },
      { key: "samplingApproach", label: "Sampling approach", type: "text" },
      {
        key: "sampleSize",
        label: "Sample size",
        type: "text",
        hint: "Number and unit, such as 27 quadrats or n = 15 interviews.",
      },
      { key: "dataCollection", label: "Data collection tools / techniques", type: "textarea" },
      { key: "analysisMethod", label: "Analysis method", type: "textarea" },
    ],
  },
  {
    id: "findings",
    title: "Findings and contribution",
    fields: [
      { key: "keyFindings", label: "Key findings", type: "textarea" },
      { key: "contributions", label: "Contributions", type: "textarea" },
    ],
  },
  {
    id: "critique",
    title: "Critique",
    fields: [
      { key: "strengths", label: "Strengths", type: "textarea" },
      { key: "limitations", label: "Limitations", type: "textarea" },
      { key: "critique", label: "Your critique and reflections", type: "textarea" },
    ],
  },
  {
    id: "myResearch",
    title: "My research",
    fields: [
      { key: "relevance", label: "Relevance to my research", type: "textarea" },
      { key: "questions", label: "Questions it raises", type: "textarea" },
    ],
  },
  {
    id: "organize",
    title: "Organize",
    hideInDetail: true,
    fields: [
      { key: "tags", label: "Tags / themes", shortLabel: "Tags", type: "tags", hint: "Separate tags with commas." },
      { key: "priority", label: "Importance / priority", shortLabel: "Priority", type: "priority" },
      { key: "reread", label: "Reread later", type: "checkbox" },
    ],
  },
];

// Every field in one flat list, in order.
export const ALL_FIELDS = FIELD_GROUPS.flatMap((group) => group.fields);

// The columns shown in Table view (the "evidence table" from class).
export const TABLE_COLUMN_KEYS = [
  "title",
  "authors",
  "year",
  "methodology",
  "sampleSize",
  "keyFindings",
  "tags",
  "priority",
];

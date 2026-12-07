// fields.js
//
// This file is the single place that defines what the tool records.
// The entry form, the detail view, the table view, search, and CSV export
// are all generated from FIELD_GROUPS below.
//
// To revise the tool, edit this file:
// add, remove, rename or reorder fields, and everything else follows.
//
// Field options:
//   key          the name the value is stored under in the database
//   label        what the person sees
//   type         text | textarea | number | url | date | select | tags | priority | checkbox
//                doi (v2)  a text box with an "Import" button that looks the DOI up on Crossref
//                quotes (v2)  a repeating list of { text, page, comment }, stored as an array
//                articleLinks (v2)  a picker for other articles, stored as an array of their ids
//   required     true if the form should not save without it
//   options      the choices for a select field
//   hint         small helper text under the input
//   placeholder  grey example text inside the input
//   hideInDetail true if the detail view already shows this field elsewhere
//   shortLabel   a shorter name for the table's column heading (optional)
//
// Options added in v2:
//   newInV2      true to show a small purple "New in v2" tag beside the label
//   defaultValue what to use when an article has no value saved. Articles saved
//                by v1 do not have the new fields, so this is how v2 reads them safely.
//   searchable   set to false to keep the field out of the search box
//   wide         true to make the field span both columns in the form
//   linkText     for a url field, the words to show as the link in the detail view

export const TOOL_VERSION_LABEL = "Version 2, revised design";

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

// New in v2. The first one is the default for new and older articles.
export const READING_STATUSES = ["To read", "Reading", "Read"];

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
      // New in v2: sits first because importing it fills in most of the fields below.
      {
        key: "doi",
        label: "DOI",
        type: "doi",
        newInV2: true,
        wide: true,
        placeholder: "10.1000/xyz123",
        hint: "Paste a DOI or a https://doi.org/ link, then press Import to fill in the citation details from Crossref.",
      },
      {
        key: "authors",
        label: "Author(s)",
        type: "text",
        required: true,
        placeholder: "Last, F.; Last, F.",
        hint: "Write each author as Last, F. and separate authors with semicolons.",
      },
      { key: "year", label: "Year", type: "number" },
      { key: "title", label: "Title", type: "text", required: true, hideInDetail: true },
      { key: "publication", label: "Publication / journal", type: "text" },
      { key: "publicationType", label: "Publication type", type: "select", options: PUBLICATION_TYPES },
      { key: "url", label: "URL", type: "url", placeholder: "https://" },
      {
        key: "pdfLink",
        label: "Link to PDF (OneDrive or Drive)",
        shortLabel: "PDF link",
        type: "url",
        newInV2: true,
        linkText: "Open PDF",
        placeholder: "https://",
        hint: "A share link to your own copy. The tool only stores the link; it never uploads the file.",
      },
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
    id: "quotes",
    title: "Quotes and page notes",
    fields: [
      {
        key: "quotes",
        label: "Quotes",
        type: "quotes",
        newInV2: true,
        hint: "Copy the words exactly, give the page number, and add your own comment on why the quote matters.",
      },
    ],
  },
  {
    id: "related",
    title: "Related articles",
    fields: [
      {
        key: "relatedIds",
        label: "Related to",
        type: "articleLinks",
        newInV2: true,
        searchable: false,
        hint: "Pick other articles in your list that this one connects to.",
      },
    ],
  },
  {
    id: "organize",
    title: "Organize",
    hideInDetail: true,
    fields: [
      { key: "tags", label: "Tags / themes", shortLabel: "Tags", type: "tags", hint: "Separate tags with commas." },
      { key: "priority", label: "Importance / priority", shortLabel: "Priority", type: "priority" },
      {
        key: "readingStatus",
        label: "Reading status",
        shortLabel: "Status",
        type: "select",
        options: READING_STATUSES,
        defaultValue: READING_STATUSES[0],
        searchable: false,
        newInV2: true,
      },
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
  "readingStatus",
];

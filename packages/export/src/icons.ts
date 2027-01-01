const paths = {
  file: "M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z M13 2v6h6 M8 12h7 M8 16h5",
  save: "M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
  reset: "M3 11a9 9 0 1 1 2 7M3 5v6h6",
  appearance: "M21 11a9 9 0 1 0-9 10h1a2 2 0 0 0 1-3.7 2 2 0 0 1 1-3.7h3A3 3 0 0 0 21 11ZM7 11h.2m2.5-4h.2M15 7h.2",
  light:
    "M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.6 1.6M18.4 18.4 20 20M4 20l1.6-1.6M18.4 5.6 20 4",
  dark: "M21 13.6A9 9 0 1 1 10.4 3 7.5 7.5 0 0 0 21 13.6Z",
  type: "M2 19 8 4l6 15M4 14h8m4-3c6-3 6 3 5 8v-5c-9-1-6 8 0 3",
  page: "M5 3h14v18H5z M9 7h6M9 11h6M9 15h3",
  border: "M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M3 12h.1M12 3h.1M21 12h.1M12 21h.1",
  table: "M3 4h18v16H3zM3 9h18M3 15h18M10 9v11",
  numbers: "M10 3 6 21m12-18-4 18M4 9h17M3 15h17",
  down: "m6 9 6 6 6-6",
  up: "m6 15 6-6 6 6",
  minus: "M5 12h14",
  plus: "M5 12h14M12 5v14",
  fit: "M3 5v14m18-14v14M6 12h12m-9-3-3 3 3 3m6-6 3 3-3 3",
  portrait: "M5 3h14v18H5z",
  landscape: "M3 5h18v14H3z",
};
export type Icon = keyof typeof paths;

export function icon(doc: Document, name: Icon) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  const path = doc.createElementNS(ns, "path");
  svg.setAttribute("class", "rst-icon");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  return svg;
}

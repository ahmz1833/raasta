import type { PdfArtifact } from "./index.js";

export function savePdf(doc: Document, file: PdfArtifact, filename = "document.pdf") {
  const url = URL.createObjectURL(new Blob([file.bytes], { type: "application/pdf" }));
  const link = doc.createElement("a");
  link.download = filename;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

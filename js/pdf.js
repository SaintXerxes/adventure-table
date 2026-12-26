// Reads the form fields of a PDF. The file stays on this computer. The reader
// is large, so it is only fetched when somebody imports a sheet.
export async function readFields(file) {
  const pdf = await import('../vendor/pdfjs/pdf.min.js');
  pdf.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.js', import.meta.url).href;
  const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()), verbosity: 0, disableFontFace: true });
  try {
    const doc = await task.promise, pages = [];
    for (let i = 1; i <= Math.min(doc.numPages, 40); i++) {
      const page = await doc.getPage(i);
      pages.push((await page.getAnnotations()).filter(a => a.fieldName).map(a => ({ name: a.fieldName, value: a.fieldValue })));
    }
    return pages;
  } finally { task.destroy(); }
}

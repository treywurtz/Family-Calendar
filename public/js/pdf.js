// Makes a real PDF file in the browser, one landscape page per month. Used by the
// "Download PDF" button, which works on phones where the print window may not open.
// Each month is drawn directly onto a canvas (see lib/canvas-page.js) at print
// resolution, then placed on a page of the chosen paper size with the usual margins.
import { PAGE_MARGIN, PAPER } from './lib/render.js';
import { drawMonthPage, drawCoverPage, loadPageFonts } from './lib/canvas-page.js';

const DPI = 200;
let jspdfLoad;
function loadJsPdf() {
  jspdfLoad ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '/vendor/jspdf.umd.min.js';
    s.onload = resolve;
    s.onerror = () => { jspdfLoad = null; reject(new Error('Could not load the PDF maker. Please check your connection and try again.')); };
    document.head.appendChild(s);
  });
  return jspdfLoad;
}

/**
 * @param {{months:number[], data:object, paperKey:string, onProgress?:(done:number,total:number)=>void}} o
 * @returns {Promise<Blob>}
 */
export async function makePdf({ months, data, paperKey, cover = null, onProgress = () => {} }) {
  await loadJsPdf();
  await loadPageFonts([...months.map(m => data.themes[m]?.template_id), ...(cover ? [cover] : [])]);
  const paper = PAPER[paperKey] || PAPER.letter;
  const wIn = paper.w - 2 * PAGE_MARGIN, hIn = paper.h - 2 * PAGE_MARGIN;
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'in', format: [paper.w, paper.h], compress: true });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(wIn * DPI);
  canvas.height = Math.round(hIn * DPI);
  const ctx = canvas.getContext('2d');
  const pages = [...(cover ? [0] : []), ...months]; // 0 = the cover page
  for (let i = 0; i < pages.length; i++) {
    onProgress(i, pages.length);
    const m = pages[i];
    if (m === 0) {
      await drawCoverPage(ctx, { year: data.year, calendar: data.calendar, events: data.events, templateId: cover, wIn, hIn, dpi: DPI });
    } else {
      await drawMonthPage(ctx, {
        year: data.year, month: m, calendar: data.calendar, events: data.events,
        theme: data.themes[m], notes: data.notes[m] || '', wIn, hIn, dpi: DPI,
      });
    }
    if (i > 0) pdf.addPage([paper.w, paper.h], 'landscape');
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', PAGE_MARGIN, PAGE_MARGIN, wIn, hIn, undefined, 'FAST');
    await new Promise(r => setTimeout(r, 0)); // let the page update the progress text
  }
  onProgress(pages.length, pages.length);
  canvas.width = canvas.height = 0;
  return pdf.output('blob');
}

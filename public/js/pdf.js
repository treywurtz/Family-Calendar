// Makes a real PDF file in the browser, one landscape page per month. Used by the
// "Download PDF" button, which works on phones where the print window may not open.
// Each month page is turned into a sharp picture (twice screen resolution) and placed on
// a page of the chosen paper size, with the same margins as printing.
import { PAGE_MARGIN, PAPER } from './lib/render.js';

const loaded = {};
function loadScript(src) {
  loaded[src] ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Could not load the PDF maker. Please check your connection and try again.'));
    document.head.appendChild(s);
  });
  return loaded[src];
}

/**
 * @param {HTMLElement} root  element holding the full-size .cal-page elements
 * @param {string} paperKey   'letter' | 'legal' | 'a4'
 * @param {(done:number,total:number)=>void} onProgress
 * @returns {Promise<Blob>}
 */
export async function makePdf(root, paperKey, onProgress = () => {}) {
  await Promise.all([loadScript('/vendor/html2canvas-pro.min.js'), loadScript('/vendor/jspdf.umd.min.js')]);
  await document.fonts.ready;
  const paper = PAPER[paperKey] || PAPER.letter;
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'in', format: [paper.h, paper.w], compress: true });
  const pages = [...root.querySelectorAll('.cal-page')];
  for (let i = 0; i < pages.length; i++) {
    onProgress(i, pages.length);
    const canvas = await window.html2canvas(pages[i], {
      scale: 2,
      backgroundColor: '#ffffff',
      logging: false,
      // The pages wait off-screen; bring the copy being photographed into view.
      onclone: doc => { const r = doc.getElementById('print-root'); if (r) { r.style.left = '0'; r.style.top = '0'; } },
    });
    if (i > 0) pdf.addPage([paper.h, paper.w], 'landscape');
    const w = paper.w - 2 * PAGE_MARGIN, h = paper.h - 2 * PAGE_MARGIN;
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', PAGE_MARGIN, PAGE_MARGIN, w, h, undefined, 'FAST');
    canvas.width = canvas.height = 0; // free the memory straight away (matters on phones)
    await new Promise(r => setTimeout(r, 0));
  }
  onProgress(pages.length, pages.length);
  return pdf.output('blob');
}

import { jsPDF } from 'jspdf';
import { toJpeg } from 'html-to-image';

export const A4_W = 794; // 210mm @96dpi
export const A4_H = 1123; // 297mm @96dpi

/**
 * A4 縦 1 ページの DOM（.pdf-page > .pdf-inner）を PDF にする。
 * 内容が 1 ページに収まらない場合は縮小して収める。
 */
export async function exportA4(page: HTMLElement, filename: string) {
  const inner = page.querySelector<HTMLElement>('.pdf-inner')!;
  inner.style.transform = '';
  inner.style.width = `${A4_W}px`;
  // 画像の読み込みを待つ
  await Promise.all(
    [...page.querySelectorAll('img')].map((img) => (img.complete ? Promise.resolve() : new Promise((r) => { img.onload = img.onerror = r; }))),
  );
  const h = inner.scrollHeight;
  if (h > A4_H) {
    const s = A4_H / h;
    inner.style.transform = `scale(${s})`;
    inner.style.width = `${A4_W / s}px`;
  }
  const dataUrl = await toJpeg(page, { pixelRatio: 2, quality: 0.92, backgroundColor: '#ffffff', width: A4_W, height: A4_H });
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  pdf.addImage(dataUrl, 'JPEG', 0, 0, 210, 297);
  pdf.save(filename);
}

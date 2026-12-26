// Throttle only between pages. Changing pace never changes the input to OCR.
export function pageDelay(ocr, elapsed, completed, fast = false) {
  if (!ocr) return completed % 8 === 0 ? 18 : 0;
  return fast ? 80 : Math.min(750, 100 + elapsed * .2);
}

// Draws Tinpan's icon (a pan seen from the side, with sound rising out of it as a waveform, its
// tallest bar in the record red) and writes every image app.json points at:
//
//   assets/icon.png         the app icon, light (1024, opaque; iOS rounds the corners)
//   assets/icon-dark.png    the app icon in dark mode (1024, transparent: iOS draws the background)
//   assets/splash.png       the launch screen's picture, light (the mark alone, transparent)
//   assets/splash-dark.png  the launch screen's picture, dark
//   assets/favicon.png      the web preview's icon (192, rounded corners)
//
// Run: node scripts/build-icons.mjs
//
// The drawing is here and nowhere else: change it here and run the script again, never edit the
// PNGs. The colors come from src/ui/theme.ts: the paper and ink, the first track color for the bars
// (the accent in dark mode), and the record red.
import { writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const light = {
  bg: '#F6F2EA',
  pan: '#1F1B16',
  bar: '#3E7CB1',
  record: '#D2382B',
};

const dark = {
  bg: '#14120F',
  pan: '#F3EEE6',
  bar: '#7FB2E5',
  record: '#FF5A4C',
};

// The waveform's bars, left to right, standing on the pan's rim. The tallest is the record red.
const BARS = [80, 150, 230, 300, 200, 260, 140, 190, 90];
const TALLEST = BARS.indexOf(Math.max(...BARS));

// The pan and its handle are one outline, so the handle grows out of the side wall rather than
// sitting on the rim; the hole near the handle's end is cut out (evenodd) and shows what's behind.
const PAN =
  'M184 584 H700 C750 584 780 574 830 562 L918 542 A20 20 0 0 1 927 581 L846 599 ' +
  'C790 612 724 640 677 668 L660 712 Q652 730 632 730 H248 Q228 730 220 712 L180 616 ' +
  'A16 16 0 0 1 184 584 Z M886 567 a10 10 0 1 0 20 0 a10 10 0 1 0 -20 0 Z';

// The mark on a 1024 grid, shifted so it sits in the middle: it spans about 122-894 across and
// 277-747 down.
function mark(c) {
  const bars = BARS.map(
    (h, i) =>
      `<rect x="${243 + i * 46}" y="${560 - h}" width="26" height="${h}" rx="13" fill="${i === TALLEST ? c.record : c.bar}"/>`,
  ).join('');
  return `<g transform="translate(-44 17)">${bars}<path d="${PAN}" fill="${c.pan}" fill-rule="evenodd"/></g>`;
}

// The whole icon is 0 0 1024 1024; the splash crops to the mark with a little room around it.
function svg(c, { background, cornerRadius = 0, crop = false }) {
  const viewBox = crop ? '102 257 812 510' : '0 0 1024 1024';
  const bg = background ? `<rect width="1024" height="1024" rx="${cornerRadius}" fill="${c.bg}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${bg}${mark(c)}</svg>`;
}

function write(path, source, size) {
  const png = new Resvg(source, { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(new URL(`../${path}`, import.meta.url), png);
  console.log(`Wrote ${path}`);
}

write('assets/icon.png', svg(light, { background: true }), 1024);
write('assets/icon-dark.png', svg(dark, { background: false }), 1024);
write('assets/splash.png', svg(light, { background: false, crop: true }), 1024);
write('assets/splash-dark.png', svg(dark, { background: false, crop: true }), 1024);
write('assets/favicon.png', svg(light, { background: true, cornerRadius: 230 }), 192);

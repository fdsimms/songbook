// Draws Tinpan's icon (a pan seen from the side, with sound rising out of it as a waveform, dark on
// orange like a song's block) and writes every image app.json points at:
//
//   assets/icon.png         the app icon, light (1024, opaque; iOS rounds the corners)
//   assets/icon-dark.png    the app icon in dark mode, orange (1024, transparent: iOS draws the background)
//   assets/icon-tinted.png  the app icon on a tinted Home Screen (1024, opaque, gray on black: iOS colors it by
//                           how light each part is, and prebuild fills anything transparent with white)
//   assets/splash.png       the launch screen's picture, light (the mark alone, transparent)
//   assets/splash-dark.png  the launch screen's picture, dark
//   assets/favicon.png      the web preview's icon (192, rounded corners)
//
// Run: node scripts/build-icons.mjs
//
// The drawing is here and nowhere else: change it here and run the script again, never edit the
// PNGs. The colors are the app's: Ember, the default song color (src/core/songColor.ts), in the bright
// version every song's block has, and what's written on one (`onTrack`, src/ui/theme.ts). The launch
// screen is the page's own color, so the bars are Ember there and the pan is what reads on it.
import { writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const EMBER = '#FF8F63';
const ON_EMBER = '#1C1420';
/** The lightest gray iOS colors on a tinted Home Screen, so the mark comes out as bright as the icons beside it. */
const TINTED = '#F2F2F2';
/** `ink` in dark mode. */
const INK_DARK = '#F3EFEA';

// The waveform's bars, left to right, standing just clear of the pan's rim (it starts at 584): few and thick enough to
// be told apart at the size of a Home Screen icon.
const BARS = [130, 240, 350, 215, 300, 170, 110];
const BAR_W = 46;

// The pan and its handle are one outline, so the handle grows out of the side wall rather than
// sitting on the rim; the hole near the handle's end is cut out (evenodd) and shows what's behind.
const PAN =
  'M184 584 H700 C750 584 780 574 830 562 L918 542 A20 20 0 0 1 927 581 L846 599 ' +
  'C790 612 724 640 677 668 L660 712 Q652 730 632 730 H248 Q228 730 220 712 L180 616 ' +
  'A16 16 0 0 1 184 584 Z M886 567 a10 10 0 1 0 20 0 a10 10 0 1 0 -20 0 Z';

// The mark on a 1024 grid, shifted so it sits in the middle (it spans 180-934 across and 206-730 down), then
// drawn 12% bigger about the middle, so it fills the icon.
const GROW = 1.12;
const SHIFT = { x: -44, y: 42 };
function mark({ pan, bars }) {
  const wave = BARS.map((h, i) => `<rect x="${213 + i * 68}" y="${556 - h}" width="${BAR_W}" height="${h}" rx="${BAR_W / 2}" fill="${bars}"/>`).join('');
  return `<g transform="translate(512 512) scale(${GROW}) translate(-512 -512)"><g transform="translate(${SHIFT.x} ${SHIFT.y})">${wave}<path d="${PAN}" fill="${pan}" fill-rule="evenodd"/></g></g>`;
}

// The whole icon is 0 0 1024 1024; the splash crops to the mark (grown) with a little room around it.
function svg(colors, { background, cornerRadius = 0, crop = false } = {}) {
  const viewBox = crop ? '52 194 920 636' : '0 0 1024 1024';
  const bg = background ? `<rect width="1024" height="1024" rx="${cornerRadius}" fill="${background}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${bg}${mark(colors)}</svg>`;
}

function write(path, source, size) {
  const png = new Resvg(source, { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(new URL(`../${path}`, import.meta.url), png);
  console.log(`Wrote ${path}`);
}

const onEmber = { pan: ON_EMBER, bars: ON_EMBER };
write('assets/icon.png', svg(onEmber, { background: EMBER }), 1024);
write('assets/icon-dark.png', svg({ pan: EMBER, bars: EMBER }), 1024);
write('assets/icon-tinted.png', svg({ pan: TINTED, bars: TINTED }, { background: '#000000' }), 1024);
write('assets/splash.png', svg({ pan: ON_EMBER, bars: EMBER }, { crop: true }), 1024);
write('assets/splash-dark.png', svg({ pan: INK_DARK, bars: EMBER }, { crop: true }), 1024);
write('assets/favicon.png', svg(onEmber, { background: EMBER, cornerRadius: 230 }), 192);

// Draws Tinpan's icon (a pan seen from above, with a fried egg whose yolk is the record dot) and
// writes every image app.json points at:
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
// PNGs. The colors are the paper, accent and record colors of src/ui/theme.ts, light and dark.
import { writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const light = {
  bg: '#F6F2EA',
  pan: '#2D5F8B',
  inside: '#24507A',
  white: '#FFFDF8',
  yolk: '#D2382B',
};

const dark = {
  bg: '#14120F',
  pan: '#7FB2E5',
  inside: '#5E93C7',
  white: '#F3EEE6',
  yolk: '#FF5A4C',
};

// The egg white: a smooth closed curve through eight points around the yolk, unevenly far out.
function eggWhite(cx, cy, radii) {
  const pts = radii.map((r, i) => [cx + r * Math.cos((i * Math.PI) / 4), cy + r * Math.sin((i * Math.PI) / 4)]);
  const n = pts.length;
  const f = (v) => Math.round(v);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [pts[(i - 1 + n) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return `${d} Z`;
}

// The mark on a 1024 grid. The hole in the handle is cut out, so it shows whatever is behind it.
function mark(c) {
  return `
  <mask id="hole" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
    <rect width="1024" height="1024" fill="#fff"/>
    <circle cx="776" cy="248" r="20" fill="#000"/>
  </mask>
  <line x1="600" y1="424" x2="780" y2="244" stroke="${c.pan}" stroke-width="72" stroke-linecap="round" mask="url(#hole)"/>
  <circle cx="452" cy="572" r="250" fill="${c.pan}"/>
  <circle cx="452" cy="572" r="212" fill="${c.inside}"/>
  <path d="${eggWhite(452, 580, [150, 172, 142, 166, 150, 178, 146, 162])}" fill="${c.white}"/>
  <circle cx="440" cy="562" r="66" fill="${c.yolk}"/>`;
}

// The whole icon is 0 0 1024 1024; the splash crops to the mark, which spans about 202-816 across
// and 208-822 down.
function svg(c, { background, cornerRadius = 0, crop = false }) {
  const viewBox = crop ? '172 178 674 674' : '0 0 1024 1024';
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

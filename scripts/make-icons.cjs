// Renders the app icon and iPhone splash screens into public/. Run: node scripts/make-icons.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const font = path.join(root, 'node_modules/@expo-google-fonts/space-grotesk/600SemiBold/SpaceGrotesk_600SemiBold.ttf');
const BG = '#141318';
const ACCENT = '#F2B544';
const ON_ACCENT = '#1A1405';

/** The mark: amber circle, with two dots joined by a line (a pair). `r` is the circle radius as a fraction of the size. */
function mark(size, r) {
  const c = size / 2;
  const R = size * r;
  const d = R * 0.16; // dot radius
  const gap = R * 0.42;
  const sw = R * 0.075;
  return `
    <circle cx="${c}" cy="${c}" r="${R}" fill="${ACCENT}"/>
    <line x1="${c - gap}" y1="${c + gap * 0.35}" x2="${c + gap}" y2="${c - gap * 0.35}" stroke="${ON_ACCENT}" stroke-width="${sw}" stroke-linecap="round"/>
    <circle cx="${c - gap}" cy="${c + gap * 0.35}" r="${d}" fill="${ON_ACCENT}"/>
    <circle cx="${c + gap}" cy="${c - gap * 0.35}" r="${d}" fill="${ON_ACCENT}"/>`;
}

function iconSvg(size, r = 0.33) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <rect width="${size}" height="${size}" fill="${BG}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${size * r * 1.22}" fill="${ACCENT}" opacity="0.10"/>
    ${mark(size, r)}
  </svg>`;
}

// iPhone screens (CSS width x height @ device pixel ratio), portrait.
const SCREENS = [
  [440, 956, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3],
  [375, 812, 3], [360, 780, 3], [414, 896, 3], [414, 896, 2], [375, 667, 2], [320, 568, 2],
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const iconsDir = path.join(root, 'public/icons');
  const splashDir = path.join(root, 'public/splash');
  fs.mkdirSync(iconsDir, { recursive: true });
  fs.mkdirSync(splashDir, { recursive: true });

  const shot = async (html, w, h, file) => {
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<html><head><style>
      @font-face { font-family: SG; src: url('data:font/ttf;base64,${fs.readFileSync(font).toString('base64')}'); }
      html,body{margin:0;background:${BG};}
    </style></head><body>${html}</body></html>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: file, omitBackground: false });
  };

  for (const s of [1024, 512, 192, 180, 167, 152, 120]) {
    await shot(iconSvg(s), s, s, path.join(iconsDir, s === 180 ? 'apple-touch-icon.png' : `icon-${s}.png`));
  }
  // Maskable: same mark, kept inside the 80% safe zone.
  await shot(iconSvg(512, 0.27), 512, 512, path.join(iconsDir, 'icon-maskable-512.png'));

  const links = [];
  for (const [w, h, dpr] of SCREENS) {
    const W = w * dpr;
    const H = h * dpr;
    const m = Math.round(W * 0.26);
    const html = `<div style="width:${W}px;height:${H}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(W * 0.06)}px;">
      <svg width="${m}" height="${m}" viewBox="0 0 ${m} ${m}">${mark(m, 0.5)}</svg>
      <div style="font-family:SG;font-weight:600;color:#F3F1EC;font-size:${Math.round(W * 0.075)}px;letter-spacing:${(W * 0.002).toFixed(1)}px;">Imagine</div>
    </div>`;
    const name = `splash-${W}x${H}.png`;
    await shot(html, W, H, path.join(splashDir, name));
    links.push(
      `    <link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)" href="splash/${name}" />`,
    );
  }
  fs.writeFileSync(path.join(root, 'scripts/splash-links.html'), links.join('\n') + '\n'); // paste into public/index.html if screens change
  await browser.close();
  console.log('icons and splash screens written');
})();

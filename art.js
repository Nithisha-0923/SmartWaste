// Inline SVG illustrations (no external images needed) and icons.
const ICONS = {
  home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  recycle: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  clipboard: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/>',
  gift: '<polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/>',
  cart: '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>',
  store: '<path d="M3 9l1.5-5h15L21 9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8"/><path d="M10 20v-5h4v5"/>',
  chart: '<line x1="12" y1="20" x2="12" y2="10"/><line x1="18" y1="20" x2="18" y2="4"/><line x1="6" y1="20" x2="6" y2="16"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  arrow: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  minus: '<line x1="5" y1="12" x2="19" y2="12"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  menu: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/>',
  leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
  ticket: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"/><path d="M13 5v2M13 11v2M13 17v2"/>',
  down: '<polyline points="6 9 12 15 18 9"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  gps: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><line x1="12" y1="1" x2="12" y2="4"/><line x1="12" y1="20" x2="12" y2="23"/><line x1="1" y1="12" x2="4" y2="12"/><line x1="20" y1="12" x2="23" y2="12"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
};
const icon = (n, s = 20) =>
  `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ""}</svg>`;

const LOGO = `<svg viewBox="0 0 64 64" width="54" height="54" aria-hidden="true">
  <defs><linearGradient id="lg1" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#7bcf4a"/><stop offset="1" stop-color="#d5f06a"/></linearGradient></defs>
  <path d="M8 56C4 28 24 6 58 4c3 32-12 54-40 54-4 0-8-1-10-2z" fill="#9ee05a"/>
  <path d="M12 52C22 38 34 26 48 16" stroke="#0b5d2e" stroke-width="3" stroke-linecap="round" fill="none" opacity=".75"/>
  <path d="M26 38c6 0 10-3 12-8M20 46c6 0 12-3 14-8" stroke="#0b5d2e" stroke-width="2.4" stroke-linecap="round" fill="none" opacity=".55"/>
</svg>`;

const HERO_ART = `<svg class="hero-art" viewBox="0 0 560 250" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe9f4"/><stop offset="1" stop-color="#e9f6e2"/></linearGradient>
    <linearGradient id="bld1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9fc3d8"/><stop offset="1" stop-color="#bcd8e8"/></linearGradient>
    <linearGradient id="bld2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b3cfdf"/><stop offset="1" stop-color="#d3e6f0"/></linearGradient>
    <pattern id="win" width="10" height="12" patternUnits="userSpaceOnUse"><rect x="2" y="3" width="6" height="6" fill="#e9f5fb" opacity=".45"/></pattern>
    <linearGradient id="grass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc656"/><stop offset="1" stop-color="#4c9c3a"/></linearGradient>
  </defs>
  <rect width="560" height="250" fill="url(#sky)" opacity=".0"/>
  <g opacity=".9">
    <rect x="200" y="70" width="52" height="130" fill="url(#bld2)"/><rect x="200" y="70" width="52" height="130" fill="url(#win)"/>
    <rect x="262" y="30" width="46" height="170" fill="url(#bld1)"/><rect x="262" y="30" width="46" height="170" fill="url(#win)"/>
    <rect x="318" y="58" width="58" height="142" fill="url(#bld2)"/><rect x="318" y="58" width="58" height="142" fill="url(#win)"/>
    <rect x="386" y="12" width="40" height="188" fill="url(#bld1)"/><rect x="386" y="12" width="40" height="188" fill="url(#win)"/>
    <rect x="434" y="80" width="56" height="120" fill="url(#bld2)"/><rect x="434" y="80" width="56" height="120" fill="url(#win)"/>
    <rect x="496" y="50" width="48" height="150" fill="url(#bld1)"/><rect x="496" y="50" width="48" height="150" fill="url(#win)"/>
  </g>
  <path d="M0 205 Q140 188 280 200 T560 196 V250 H0Z" fill="url(#grass)"/>
  <path d="M0 232 Q200 214 560 226 V250 H0Z" fill="#6a7f72" opacity=".55"/>
  <g>
    <rect x="150" y="150" width="9" height="56" fill="#6b4a2f"/><circle cx="154" cy="140" r="34" fill="#2f8f3e"/><circle cx="134" cy="158" r="24" fill="#3da24a"/><circle cx="176" cy="156" r="26" fill="#37983f"/>
    <rect x="520" y="156" width="8" height="50" fill="#6b4a2f"/><circle cx="524" cy="146" r="28" fill="#2f8f3e"/><circle cx="508" cy="162" r="20" fill="#3da24a"/>
    <rect x="62" y="170" width="7" height="40" fill="#6b4a2f"/><circle cx="65" cy="162" r="22" fill="#37983f"/>
  </g>
  <g font-family="Segoe UI Symbol, Arial, sans-serif" text-anchor="middle">
    <g transform="translate(232 120)"><rect x="0" y="12" width="62" height="78" rx="6" fill="#2e9d36"/><rect x="-4" y="2" width="70" height="16" rx="5" fill="#25832c"/><text x="31" y="66" font-size="34" fill="#fff">♻</text></g>
    <g transform="translate(306 118)"><rect x="0" y="12" width="62" height="78" rx="6" fill="#1f86d6"/><rect x="-4" y="2" width="70" height="16" rx="5" fill="#1a6fb3"/><text x="31" y="66" font-size="34" fill="#fff">♻</text></g>
    <g transform="translate(380 120)"><rect x="0" y="12" width="62" height="78" rx="6" fill="#f7b500"/><rect x="-4" y="2" width="70" height="16" rx="5" fill="#d99a00"/><text x="31" y="66" font-size="34" fill="#fff">♻</text></g>
  </g>
  <g fill="#7cc656"><path d="M18 40c8-14 22-16 30-12-4 12-16 20-30 12z"/><path d="M300 22c4-8 12-10 17-7-2 7-9 11-17 7z" opacity=".8"/></g>
</svg>`;

const ORB_ART = `<svg class="orb-art" viewBox="0 0 160 160" aria-hidden="true">
  <defs><radialGradient id="orb" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#e8ffe0"/><stop offset=".55" stop-color="#7fe08a"/><stop offset="1" stop-color="#1f9d55"/></radialGradient>
  <radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#9dffb0" stop-opacity=".55"/><stop offset="1" stop-color="#9dffb0" stop-opacity="0"/></radialGradient></defs>
  <circle cx="80" cy="80" r="78" fill="url(#glow)"/>
  <circle cx="80" cy="80" r="52" fill="url(#orb)" opacity=".92"/>
  <circle cx="80" cy="80" r="52" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2"/>
  <path d="M80 112V86" stroke="#1d7a3a" stroke-width="5" stroke-linecap="round"/>
  <path d="M80 90c-14 2-24-6-26-20 14-2 24 6 26 20z" fill="#1d7a3a"/><path d="M80 82c10-12 22-14 32-10-2 14-14 22-32 10z" fill="#2f9e4f"/>
  <ellipse cx="80" cy="118" rx="26" ry="6" fill="#0b4f27" opacity=".35"/>
</svg>`;

const GIFT_BOX = `<svg class="gift-box" viewBox="0 0 96 96" aria-hidden="true">
  <rect x="10" y="46" width="76" height="46" rx="6" fill="#1f9d4a"/><rect x="4" y="32" width="88" height="20" rx="6" fill="#2fb85a"/>
  <rect x="42" y="32" width="12" height="60" fill="#ffd24a"/>
  <path d="M48 32c-12-20-32-12-22 0 6 6 16 4 22 0zM48 32c12-20 32-12 22 0-6 6-16 4-22 0z" fill="none" stroke="#ffd24a" stroke-width="6" stroke-linecap="round"/>
</svg>`;

const GIFT_ART = `<svg class="gift-art" viewBox="0 0 190 160" aria-hidden="true">
  <defs><linearGradient id="tk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd24a"/><stop offset="1" stop-color="#f59e0b"/></linearGradient>
  <radialGradient id="bub" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity=".2"/></radialGradient></defs>
  <circle cx="98" cy="86" r="66" fill="url(#bub)" opacity=".8"/>
  <g transform="rotate(-14 98 86)"><rect x="44" y="52" width="108" height="68" rx="12" fill="url(#tk)"/><circle cx="44" cy="86" r="10" fill="#dff3d6"/><circle cx="152" cy="86" r="10" fill="#dff3d6"/>
  <text x="98" y="101" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="46" fill="#fff">%</text></g>
  <g fill="#ffc83d"><path d="M170 20l3 8 8 3-8 3-3 8-3-8-8-3 8-3z"/><path d="M20 120l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/></g>
</svg>`;

const GLOBE_ART = `<svg class="globe-art" viewBox="0 0 180 180" aria-hidden="true">
  <defs><radialGradient id="gl" cx=".38" cy=".3" r=".85"><stop offset="0" stop-color="#9fe0ff"/><stop offset=".6" stop-color="#2d8fdc"/><stop offset="1" stop-color="#145c9c"/></radialGradient></defs>
  <circle cx="90" cy="100" r="58" fill="url(#gl)"/>
  <path d="M52 86c10-14 24-14 30-6 4 8-4 14-2 22 2 8-10 10-14 4-6-8-20-8-14-20z" fill="#4cc062"/>
  <path d="M98 70c10-8 26-4 28 8 2 10-8 12-6 22 2 10-12 16-18 6-6-8 2-14-2-22-3-6-6-8-2-14z" fill="#3ea956"/>
  <ellipse cx="90" cy="162" rx="64" ry="12" fill="#3da24a"/><ellipse cx="90" cy="158" rx="56" ry="9" fill="#58c05a"/>
  <path d="M90 42V22" stroke="#1d7a3a" stroke-width="5" stroke-linecap="round"/>
  <path d="M90 28c-14 2-22-6-24-18 12-2 22 6 24 18z" fill="#4cc062"/><path d="M90 24c8-10 20-12 28-8-2 12-12 18-28 8z" fill="#7bd36b"/>
</svg>`;

const PROMO_SIDE = `<svg class="side-art" viewBox="0 0 200 110" aria-hidden="true">
  <defs><radialGradient id="sg" cx=".4" cy=".3" r=".85"><stop offset="0" stop-color="#9fe0ff"/><stop offset=".6" stop-color="#2d8fdc"/><stop offset="1" stop-color="#145c9c"/></radialGradient></defs>
  <ellipse cx="100" cy="98" rx="80" ry="12" fill="#3da24a" opacity=".85"/>
  <circle cx="100" cy="52" r="38" fill="url(#sg)"/>
  <path d="M76 44c8-10 18-10 22-4 3 6-3 10-1 16-3 6-10 6-12 2-4-6-14-6-9-14z" fill="#4cc062"/>
  <path d="M108 36c8-4 18 0 18 8 0 8-8 8-6 16-2 6-10 8-12 2-4-6 2-10-2-16-2-4-2-6 2-10z" fill="#3ea956"/>
  <path d="M100 14V4" stroke="#1d7a3a" stroke-width="4" stroke-linecap="round"/><path d="M100 8c-8 1-13-4-14-10 8-1 13 4 14 10z" fill="#58c05a"/><path d="M100 6c4-6 12-7 16-4-1 7-8 10-16 4z" fill="#7bd36b"/>
</svg>`;

// Egenritade linjeikoner (SVG). Färg och skugga sätts i css.
const svg = innehall => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${innehall}</svg>`;
const linje = d => `<path d="${d}"/>`;
const fylld = d => `<path d="${d}" fill="currentColor" stroke="none"/>`;

export const KATEGORIIKON = {
  huvudstader: svg(fylld('M12 1.5l1.1 2.3 2.5.3-1.8 1.7.5 2.5-2.3-1.2-2.3 1.2.5-2.5-1.8-1.7 2.5-.3z') + linje('M5 14a7 4.5 0 0 1 14 0zM6.5 16.5v3.5M10 16.5v3.5M14 16.5v3.5M17.5 16.5v3.5M3.5 22h17')),
  stader: svg(linje('M3 21V11h5v10M8 21V3h8v18M16 21V9h5v12M2 21h20M11 7h2M11 11h2M11 15h2M5.5 14.5v.1M5.5 17.5v.1M18.5 13v.1M18.5 17v.1')),
  lander: svg(linje('M5 22V3M5 4c5-3 8 3 14 0v10c-6 3-9-3-14 0')),
  floder: svg(linje('M14 2c-8 4 5 7-3 11s-4 7-2 9M19 3c-7 4 4 7-3 11s-4 5-3 8M3 8l2-3 2 3M17 19l2-3 2 3')),
  sjoar: svg(linje('M3 12c0-5 5-8 10-7s9 4 8 8-6 7-12 6-6-3-6-7zM7 11q1.7-1.7 3.4 0t3.4 0 3.4 0M9 15q1.5-1.5 3 0t3 0')),
  berg: svg(linje('M2 20L9 7l4 7 2.500-3.500L22 20zM6.500 12l2.500 1.500 2.500-1.500')),
  oknar: svg('<circle cx="17" cy="6" r="3"/>' + linje('M2 18c4-6 9-6 14 0 2-3 4-3 6-1M2 22c5-3 11-3 20 0M6 12V4M6 9H3.500V6.500M6 8h2.500V5.500')),
  oar: svg(linje('M13 17c0-5-.5-7-2-9M11 8C9 5 5 5 3 8c3-.7 5-.5 8 0zM11 8c1-4 5-5 8-3-3 0-5 1-8 3zM11 8c4-1 7 1 7 5-2-3-4-4-7-5zM6 18c2-3 10-3 12 0M2 21q2.500-2 5 0t5 0 5 0 5 0')),
  sevardheter: svg(linje('M12 2L3 7.500h18zM5 11v7M9.700 11v7M14.300 11v7M19 11v7M3.500 18.500h17M2 22h20')),
  stadioner: svg('<ellipse cx="12" cy="9" rx="9" ry="4.500"/>' + linje('M3 9v7c0 2.500 4 4.500 9 4.500s9-2 9-4.500V9M7.500 12.500v7M12 13.500v7.500M16.500 12.500v7')),
  parker: svg(linje('M12 22v-5M12 17c-4 0-6-2.500-6-5.500C6 8 9 5 12 2c3 3 6 6 6 9.500 0 3-2 5.500-6 5.500zM8.500 22h7M12 11v6M12 14l-2-2M12 12l2-2')),
  flygplatser: svg(linje('M21 15.500L13.500 11V5a1.500 1.500 0 0 0-3 0v6L3 15.500V18l7.500-2.200V20L8.500 21.500V22.500L12 21.500l3.500 1V21.500L13.500 20v-4.200L21 18z')),
  landskap: svg(linje('M12 3c3 0 6 2 6 5 0 2-1 3-1 5s2 3 2 5c0 2-3 3-7 3s-7-1-7-3c0-2 2-3 2-5S6 10 6 8c0-3 3-5 6-5zM9 9h6M8 14h8')),
  landskapsdjur: svg(linje('M12 20c-3 0-5-1.500-5-3.500S9.500 13 12 13s5 1.500 5 3.500S15 20 12 20zM5 11a1.500 2 0 1 0 0-.1M9 7a1.500 2 0 1 0 0-.1M15 7a1.500 2 0 1 0 0-.1M19 11a1.500 2 0 1 0 0-.1')),
  landskapsfagel: svg(linje('M3 15c3-1 5-3 6-6 1-2 3-3 5-2l4 2-3 1c0 4-3 8-8 8-2 0-4-1-4-3zM17 8l4 1M9 21l-1 2M12 21l1 2')),
  landskapsfisk: svg(linje('M2 12c4-5 10-6 15-2l5-3v10l-5-3c-5 4-11 3-15-2zM7 11.500h.01')),
  landskapsvaxt: svg(linje('M12 22V11M12 11c-3 0-4-3-3-6 3 0 4 3 3 6zM12 11c3 0 4-3 3-6-3 0-4 3-3 6zM12 15c-2.500 0-4-1-4.500-3M12 17c2.500 0 4-1 4.500-3')),
  lan: svg(linje('M5 4h9l5 4v12H5zM5 11h14M12 4v7M10 11v9')),
  kommuner: svg(linje('M4 6l5-3 6 2 5 1v12l-5 3-6-2-5 1zM9 3v16M15 5v16M4 12h5M15 10h5')),
  sverige: svg('<rect x="3" y="5" width="18" height="14" rx="1.5" fill="currentColor" stroke="none" opacity=".28"/>' + fylld('M7.5 5H11v5.25h10v3.5H11V19H7.5v-5.25H3v-3.5h4.5z')),
  sevsverige: svg(linje('M3 21V9h2v2h1.500V9h2v7h7V9h2v2H17V9h2v0M19 9v12M2 21h20M10 21v-2a2 2 0 0 1 4 0v2M12 16V2.500M12 3h5v3.500h-5'))
};

const staplar = antal => svg([0, 1, 2].map(i =>
  `<rect x="${3.5 + i * 6.5}" y="${14 - i * 5}" width="4" height="${7 + i * 5}" rx="1.5" fill="currentColor" stroke="none" opacity="${i < antal ? 1 : .25}"/>`).join(''));
export const NIVAIKON = { latt: staplar(1), medel: staplar(2), svar: staplar(3) };

export const POANGIKON = {
  avstand: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>'),
  placering: svg(linje('M3 21v-7h6v7M9 21V9h6v12M15 21v-5h6v5M2 21h20') + fylld('M12 1.5l.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z'))
};

// Stoppur: tårtbiten visar tidens andel av en minut. 0 = ingen tidsgräns.
export function tidsikon(sekunder) {
  if (!sekunder) return svg(linje('M12 12c-2.500-5-9-5-9 0s6.500 5 9 0 9-5 9 0-6.500 5-9 0z'));
  const v = sekunder / 60 * 2 * Math.PI;
  const bit = sekunder >= 60 ? '<circle cx="12" cy="13.500" r="5.500" fill="currentColor" stroke="none"/>'
    : fylld(`M12 13.5V8A5.5 5.5 0 ${sekunder > 30 ? 1 : 0} 1 ${(12 + 5.5 * Math.sin(v)).toFixed(2)} ${(13.5 - 5.5 * Math.cos(v)).toFixed(2)}z`);
  return svg(linje('M9.500 2h5M12 2v3M18.500 6l1.500-1.500') + '<circle cx="12" cy="13.500" r="8.500"/>' + bit);
}

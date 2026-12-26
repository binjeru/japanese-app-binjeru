"use strict";
// Karteikasten als Bild: flach von der Seite, fünf Fächer nebeneinander. Jedes Fach ist so breit, wie es Karten hat
// (kleine Fächer bekommen eine Mindestbreite), vor jedem Fach eine farbige Trennkarte mit Reiter; fällige Karten
// sind vorne im Fach rot eingefärbt. Darunter eine Zeile mit Nummer, Anzahl, Name und fälligen Karten.
// Für Lernkartei und Kanji. clickable: Fächer und Zeile tragen data-box (Wortliste aufklappen).

const Kasten = (() => {
  const W = 520, H = 140, X0 = 6, X1 = 514, FLOOR = 132, CH = 72, WALL = 30, GAP = 6, MIN_W = 31;

  function html({ counts, due = [0, 0, 0, 0, 0], names, open = 0, clickable = false, label = "Karten" }) {
    // Breite proportional zur Kartenzahl, aber jedes Fach mindestens so breit, dass sich die Reiter nicht berühren
    const avail = X1 - X0 - 8 - 5 * GAP;
    let k = avail / Math.max(1, counts.reduce((a, b) => a + b, 0));
    for (let it = 0; it < 6; it++) {
      const small = counts.filter(n => n * k < MIN_W);
      const rest = counts.filter(n => n * k >= MIN_W).reduce((a, b) => a + b, 0);
      if (!rest) break;
      k = (avail - small.length * MIN_W) / rest;
    }
    const len = counts.map(n => Math.max(MIN_W, n * k) / k);
    let svg = `<rect x="${X0}" y="${FLOOR - CH + 10}" width="${X1 - X0}" height="${CH - 10}" class="kasten-inner"/>`;
    let tabs = "", nums = "";
    let x = X0 + 4;
    for (let i = 0; i < 5; i++) {
      const b = i + 1, w = len[i] * k;
      const fach = [];
      fach.push(`<rect x="${x + 1}" y="${FLOOR - CH - 12}" width="3" height="${CH + 12}" style="fill:var(--u${b})"/>`);
      tabs += `<g${clickable ? ` data-box="${b}"` : ""}><rect x="${x}" y="${FLOOR - CH - 38}" width="30" height="27" rx="4" class="kasten-tab" style="fill:var(--b${b});stroke:var(--u${b})"/>
        <text x="${x + 15}" y="${FLOOR - CH - 18}" text-anchor="middle" class="kasten-tabnum">${b}</text></g>`;
      const cx = x + GAP;
      fach.push(`<rect x="${cx}" y="${FLOOR - CH}" width="${w}" height="${CH}" class="kasten-paper"/>`);
      if (due[i] && counts[i]) {
        const dw = Math.max(3, w * Math.min(1, due[i] / counts[i]));
        fach.push(`<rect x="${cx}" y="${FLOOR - CH}" width="${dw}" height="${CH}" class="kasten-due"/>`);
      }
      // Kartenkanten: etwa alle 2,5 px eine Linie, bei wenigen Karten eine pro Karte
      const per = counts[i] ? w / counts[i] : w;
      const step = Math.max(2.5, per);
      for (let lx = cx + step; lx < cx + w - 0.8; lx += step) fach.push(`<line x1="${lx.toFixed(1)}" y1="${FLOOR - CH}" x2="${lx.toFixed(1)}" y2="${FLOOR}" class="kasten-edge"/>`);
      svg += clickable ? `<g data-box="${b}" class="kasten-fach${open === b ? " open" : ""}">${fach.join("")}</g>` : fach.join("");
      nums += `<text x="${(cx + w / 2).toFixed(1)}" y="${FLOOR - 10}" text-anchor="middle" class="kasten-num">${counts[i]}</text>`;
      x = cx + w;
    }
    svg += `<rect x="${X0}" y="${FLOOR - WALL}" width="${X1 - X0}" height="${WALL}" rx="3" class="kasten-wall"/>` + nums + tabs;
    const Tag = clickable ? "button" : "div";
    const leg = counts.map((n, i) => {
      const b = i + 1;
      return `<${Tag} class="kasten-chip kasten-chip-${b}${open === b ? " open" : ""}"${clickable ? ` data-box="${b}" aria-expanded="${open === b}" title="${label} in Fach ${b} anzeigen"` : ""}>
        <b>${b} · ${n}</b><span class="kasten-name">${names[i]}</span><span class="${due[i] ? "kasten-chip-due" : "hint"}">${due[i] ? `${due[i]} fällig` : "–"}</span></${Tag}>`;
    }).join("");
    return `
      <div class="kasten${clickable ? " clickable" : ""}">
        <svg viewBox="0 0 ${W} ${H}" class="kasten-svg" role="img" aria-label="Karteikasten: ${counts.map((n, i) => `Fach ${i + 1} ${n}`).join(", ")}">${svg}</svg>
        <div class="kasten-leg">${leg}</div>
      </div>`;
  }

  return { html };
})();

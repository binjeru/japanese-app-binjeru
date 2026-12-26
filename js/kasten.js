"use strict";
// Fächer als schlichte Kacheln in den Fachfarben: Nummer, Name, Anzahl, fällige Karten und nach wie vielen Tagen
// die Karten eines Fachs abgefragt werden (intervals: Tage nach Eintritt ins Fach, last: Zusatz für Fach 5).
// Für Lernkartei und Kanji. clickable: Kacheln sind Knöpfe mit data-box (Wortliste aufklappen).

const Kasten = (() => {
  function html({ counts, due = [0, 0, 0, 0, 0], names, intervals, last = "", open = 0, clickable = false, label = "Karten" }) {
    const every = b => intervals ? (intervals[b] === 1 ? "täglich" : `nach ${intervals[b]} Tagen`) + (b === 5 && last ? ` · ${last}` : "") : "";
    const Tag = clickable ? "button" : "div";
    return `
      <div class="boxes4 boxes5 compact">${counts.map((n, i) => {
        const b = i + 1;
        return `
        <${Tag} class="box4 box4-${b}${open === b ? " open" : ""}"${clickable ? ` data-box="${b}" aria-expanded="${open === b}" title="${label} in Fach ${b} anzeigen"` : ""}>
          <div class="box4-head"><b>Fach ${b}</b><span>${names[i]}</span></div>
          <div class="box4-count">${n}</div>
          <div class="box4-due">${due[i] ? `${due[i]} fällig` : "&nbsp;"}</div>
          ${intervals ? `<div class="box4-help">${every(b)}</div>` : ""}
        </${Tag}>`;
      }).join("")}
      </div>`;
  }

  return { html };
})();

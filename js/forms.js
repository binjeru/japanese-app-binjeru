"use strict";
// Konjugierte Formen zerlegen: 行っちゃう = 行く + ちゃう (てしまう: ganz, endgültig – oft „leider“).
// Arbeitet mit den Lesungen der Form und der Grundform (aus dem Wörterbuch): gemeinsamer Anfang weg,
// im Rest von links nach rechts bekannte Endungen suchen; was keine Endung ist (Stammlaut wie か in
// 書かない, っ/ん), wird übersprungen. Eine Faustregel zum Lesenlernen, keine vollständige Grammatik.
const Forms = (() => {
  const NEG = "Verneinung (ない)";
  const PAST = "Vergangenheit (た)";
  // [Endung, Erklärung …]; mehrere Erklärungen = mehrere Bausteine in einer Endung
  const ENDINGS = [
    ...[..."えけせてねへめれげべぺ"].map(k => [k + "ば", "wenn (〜ば)"]),
    ["ちゃいけない", "darf nicht (〜てはいけない)"], ["じゃいけない", "darf nicht (〜てはいけない)"],
    ["なきゃ", "muss … (〜なければ)"], ["なくちゃ", "muss … (〜なくては)"], ["なければ", "muss … / wenn nicht"],
    ["ちゃった", "ganz, endgültig – oft „leider“ (〜てしまう)", PAST], ["じゃった", "ganz, endgültig – oft „leider“ (〜てしまう)", PAST],
    ["ちゃって", "ganz, endgültig – oft „leider“ (〜てしまう)", "て-Form: und …"], ["じゃって", "ganz, endgültig – oft „leider“ (〜てしまう)", "て-Form: und …"],
    ["ちゃ", "〜ては: wenn man … (oft mit „darf nicht“)"], ["じゃ", "〜では: wenn man … (oft mit „darf nicht“)"],
    ["ちゃう", "ganz, endgültig – oft „leider“ (〜てしまう)"], ["じゃう", "ganz, endgültig – oft „leider“ (〜てしまう)"],
    ["てしまった", "ganz, endgültig – oft „leider“ (〜てしまう)", PAST], ["でしまった", "ganz, endgültig – oft „leider“ (〜てしまう)", PAST],
    ["てしまう", "ganz, endgültig – oft „leider“ (〜てしまう)"],
    ["ていた", "Verlaufsform / Zustand (〜ている)", PAST], ["でいた", "Verlaufsform / Zustand (〜ている)", PAST],
    ["てた", "Verlaufsform / Zustand (〜ている, kurz)", PAST], ["でた", "Verlaufsform / Zustand (〜ている, kurz)", PAST],
    ["ている", "Verlaufsform / Zustand (〜ている)"], ["でいる", "Verlaufsform / Zustand (〜ている)"],
    ["てる", "Verlaufsform / Zustand (〜ている, kurz)"], ["でる", "Verlaufsform / Zustand (〜ている, kurz)"],
    ["なかった", NEG, PAST], ["くなかった", NEG, PAST], ["くない", NEG], ["かった", PAST],
    ["くて", "て-Form des Adjektivs: und …"],
    ["ませんでした", "höflich (ます)", NEG, PAST], ["ましょう", "höflich (ます)", "Vorschlag: lass uns …"], ["でしょう", "wohl, nicht wahr? (でしょう)"],
    ["ません", "höflich (ます)", NEG], ["ました", "höflich (ます)", PAST], ["ます", "höflich (ます)"],
    ["なさい", "Aufforderung (〜なさい)"],
    ["たかった", "möchte (〜たい)", PAST], ["たい", "möchte (〜たい)"],
    ["させ", "lassen, veranlassen (させる)"], ["られ", "können / Passiv / höflich (られる)"],
    ["せり", "altertümlich: tat, hat getan (〜した)"],
    ["たら", "wenn, sobald (〜たら)"], ["だら", "wenn, sobald (〜たら)"], ["たり", "unter anderem (〜たり)"], ["だり", "unter anderem (〜たり)"],
    ["そう", "sieht aus wie …, scheint (〜そう)"], ["ながら", "während, gleichzeitig (〜ながら)"],
    ["よう", "Wille / Vorschlag: will …, lass uns … (〜よう)"],
    ["ないで", "ohne zu … / bitte nicht (〜ないで)"], ["ない", NEG], ["ねー", "Verneinung (ない, grob)"], ["ねえ", "Verneinung (ない, grob)"],
    ["なく", "Verneinung (ない), verbindend"], ["ぬ", "Verneinung (altertümlich, = ない)"], ["ず", "Verneinung (altertümlich: ohne zu …)"],
    ["れ", "können / Passiv (れる)"], ["せ", "lassen, veranlassen (せる)"],
    ["ば", "wenn (〜ば)"], ["た", PAST], ["だ", PAST], ["て", "て-Form: und …, verbindet"], ["で", "て-Form: und …, verbindet"],
  ];
  ENDINGS.sort((a, b) => b[0].length - a[0].length);   // die längste passende Endung gewinnt (ちゃう vor ちゃ)
  // Nur am Wortende: sonst wären es Stammlaute
  const AT_END = [
    ["う", "Wille / Vorschlag: will …, lass uns … (〜う)"],
    ["き", "altertümlich für 〜い (vor einem Nomen)"],
    ["なる", "altertümlich für 〜な (vor einem Nomen)"],
    ["す", "altertümlich für する"],
    ["し", "altertümlich: die … (〜し = 〜した, vor einem Nomen)"],
    ["く", "Adverbform des Adjektivs (〜く)"],
    ["な", "vor einem Nomen (〜な)"],
    ["ー", "gedehnt gesprochen (Umgangssprache)"],
    ["え", "Befehlsform: tu …!"], ["け", "Befehlsform: tu …!"], ["せ", "Befehlsform: tu …!"], ["て", "Befehlsform: tu …!"],
    ["ね", "Befehlsform: tu …!"], ["べ", "Befehlsform: tu …!"], ["め", "Befehlsform: tu …!"], ["れ", "Befehlsform: tu …! (vor そう: Stamm von „können“)"],
  ];
  const kata2hira = s => s.replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const STEM = "Stammform: verbindet, „und …“ (schriftlich)";
  const A_ROW = "あかさたなはまやらわがざだばぱ";
  const U2I = { う: "い", く: "き", す: "し", つ: "ち", ぬ: "に", ふ: "ひ", む: "み", る: "り", ぐ: "ぎ", ず: "じ", ぶ: "び", ぷ: "ぴ" };

  // form, base: Lesungen (Kana). Ergebnis: [{ end, text }] oder [] (nichts erkannt)
  function explain(form, base) {
    form = kata2hira(form || ""); base = kata2hira(base || "");
    if (!form || !base || form === base) return [];
    let i = 0;
    while (i < form.length && i < base.length && form[i] === base[i]) i++;
    // unregelmässig: する (し, さ, せ), くる (き, こ), いい (よかった) – der erste Laut wechselt
    if (!i && ((base === "する" && "しさせ".includes(form[0])) || (base === "くる" && "きこ".includes(form[0])) || (base === "いい" && form[0] === "よ"))) i = 1;
    if (base === "する" && form === "し") return [{ end: "", text: STEM }];
    if (!i) return [];                      // anderer Anfang (お友達, お出し): keine Konjugation
    let rest = form.slice(i);
    const out = [];
    const verb = /[うくすつぬふむゆるぐずぶぷ]$/.test(base);
    const adj = base.endsWith("い");
    // Stammlaut, der wie eine Endung aussieht (持たない, 遊ばない, 死なない): überspringen
    if (verb && rest.length > 1 && "ただばな".includes(rest[0]) && /^(な[いかくけ]|れ|せ|ず|ぬ)/.test(rest.slice(1))) rest = rest.slice(1);
    let prev = "";                          // zuletzt übersprungener Stammlaut
    while (rest) {
      const hit = ENDINGS.find(([e]) => rest.startsWith(e) && !(e === "れ" && rest === "れ") && !(e === "せ" && rest === "せ"));
      if (hit) {
        const [e, ...texts] = hit;
        texts.forEach((t, k) => out.push({ end: k ? "" : e, text: t }));
        rest = rest.slice(e.length);
        continue;
      }
      const end = AT_END.find(([e]) => rest === e);
      if (end) {
        // Befehlsform nur bei Verben, く/き nur bei Adjektiven; し nach einer Grundform auf す ist die Stammform
        if (end[1].startsWith("Befehl") && !verb) break;
        // nach einem a-Laut ist れ/せ der Stamm von Passiv bzw. „lassen“ (書かれ, 行かせ), kein Befehl
        if (prev && A_ROW.includes(prev) && end[0] === "れ") { out.push({ end: "れ", text: "Passiv / können (れる)" }); break; }
        if (prev && A_ROW.includes(prev) && end[0] === "せ") { out.push({ end: "せ", text: "lassen, veranlassen (せる)" }); break; }
        if (["き", "く"].includes(end[0]) && !adj) break;
        if (end[0] === "し" && (base.endsWith("す") || base === "する")) out.push({ end: "し", text: STEM });
        else out.push({ end: end[0], text: end[1] });
        break;
      }
      prev = rest[0];
      rest = rest.slice(1);                 // Stammlaut, っ, ん …
    }
    if (!out.length && verb) {
      // „können“ bei 5-stufigen Verben: e-Laut + る (使える, 追い払える)
      if (/[えけせてねへめれげべぺ]る$/.test(form) && !base.endsWith(form.slice(-2))) return [{ end: form.slice(-2), text: "können (Potentialform)" }];
      // Stammform: i-Laut statt u-Laut (進む → 進み, 遊ぶ → 遊び) oder der blosse Stamm (終える → 終え)
      const iStem = base.slice(0, -1) + (U2I[base.slice(-1)] || "");
      if (form === iStem || (form.length < base.length && base.endsWith("る") && base.startsWith(form))) return [{ end: "", text: STEM }];
    }
    return out;
  }

  return { explain };
})();

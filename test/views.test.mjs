/* The components, rendered. No framework and no browser: Vite compiles the JSX the
   way the build does and React prints it as HTML.
   node test/views.test.mjs  (or: npm test)

   This sees what a component draws first, not what it does when clicked. That is
   enough for the two things nobody notices by looking: which language a screen
   reader is told a word is in, and whether a row can be reached without a mouse. */
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "vite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

let pass = 0, fail = 0;
const eq = (got, want, label) => {
  if (got === want) { pass++; return; }
  fail++;
  console.log(`  FAIL ${label}\n       got  ${got}\n       want ${want}`);
};
const group = (name) => console.log(name);

/* Settings reads the saved API key while it draws. */
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });

const vite = await createServer({
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true },
});
const load = (file) => vite.ssrLoadModule("/src/" + file);
const h = React.createElement;
const draw = (type, props) => renderToStaticMarkup(h(type, props)).replace(/<style>[\s\S]*?<\/style>/g, "");

/* ---------------- reading the HTML back ---------------- */
const VOID = new Set(["input", "br", "hr", "img"]);
const unescape = (s) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** Every piece of text, with the tags it sits inside. */
function texts(html) {
  const open = [], out = [];
  for (const [, close, tag, attrs, text] of html.matchAll(/<(\/?)([a-zA-Z0-9]+)([^>]*)>|([^<]+)/g)) {
    if (text !== undefined) { out.push({ text: unescape(text), inside: [...open] }); continue; }
    if (close) open.pop();
    else if (!VOID.has(tag) && !attrs.endsWith("/")) open.push({ tag, attrs });
  }
  return out;
}
const hidden = (t) => t.inside.some((x) => /aria-hidden="true"/.test(x.attrs));
const langOf = (t) => [...t.inside].reverse().map((x) => x.attrs.match(/ lang="(\w+)"/)?.[1]).find(Boolean) ?? "en";
/** What a screen reader says: everything not hidden from it, run together. */
const heard = (html) => texts(html).filter((t) => !hidden(t)).map((t) => t.text).join("");

const KANA_KANJI = /[ぁ-んァ-ヺ一-龯々〆]/;
const LATIN_WORD = /[A-Za-z]{2,}/;

/** Japanese outside lang="ja" is read out by the English voice, which skips it or
 *  spells it; English inside it is the same mistake the other way round. */
function languages(html, label) {
  /* A menu option is plain text by definition: there is nowhere to put a mark. */
  const said = texts(html).filter((t) => !hidden(t) && t.inside.at(-1)?.tag !== "option");
  eq(said.filter((t) => KANA_KANJI.test(t.text) && langOf(t) !== "ja").map((t) => t.text).join(" | "), "",
    `${label} · all Japanese is marked as Japanese`);
  eq(said.filter((t) => LATIN_WORD.test(t.text) && langOf(t) === "ja").map((t) => t.text).join(" | "), "",
    `${label} · no English is marked as Japanese`);
}

/* ---------------- fixtures ---------------- */
const { conjugate, FORM_HINT } = await load("engine.js");
const { DEFAULTS } = await load("settings.js");
const { EMPTY, record } = await load("stats.js");
const word = (id, w, reading, meaning, type, more) => ({ id, word: w, reading, meaning, type, addedAt: 1, ...more });
const deck = [
  word("a", "食べる", "たべる", "to eat", "ichidan", { jlpt: "N5", trans: "trans", common: true }),
  word("b", "行く", "いく", "to go", "godan", { trans: "intrans" }),
  word("c", "高い", "たかい", "tall; expensive", "i-adj"),
  word("d", "静か", "しずか", "quiet", "na-adj"),
  word("e", "テレビ", "テレビ", "television", "noun"),
  word("f", "する", "する", "to do", "suru", { examples: [{ ja: "宿題をします。", kana: "しゅくだいをします。", en: "I do my homework." }] }),
];
const stats = deck.reduce((s, w) => record(record(s, w, "te", true, 1), w, "te", false, 2), EMPTY);
const noop = () => {};

const ui = await load("ui.jsx");
const view = async (name) => (await load(name + ".jsx")).default;
const Quiz = await view("Quiz");
const VocabView = await view("VocabView");

/* ---------------- drilling a few new words ---------------- */
group("drilling new words");
/* The brief drills the words added since last time, which is often one or two.
   The wrong answers have to come from the rest of the deck: two words cannot
   supply three of them to each other. */
const meaningCount = (words, allWords) =>
  Number(heard(draw(Quiz, { words, allWords, script: "furigana", settings: DEFAULTS, stats: EMPTY })).match(/Meaning意味(\d+)/)?.[1]);
eq(meaningCount(deck.slice(0, 1), deck), 2, "one new word is asked both ways");
eq(meaningCount(deck.slice(0, 2), deck), 4, "two new words are each asked both ways");
eq(meaningCount(deck, deck), 12, "a whole-deck quiz asks every word both ways");
eq(meaningCount(deck.slice(0, 1), deck.slice(0, 1)), 0, "a one-word deck has nothing to choose between");

/* ---------------- Enter ---------------- */
group("Enter while typing Japanese");
/* On a Japanese keyboard Enter first accepts the conversion being offered. That
   key press belongs to the keyboard; only the next one is an answer. */
{
  const presses = (e) => { let n = 0; ui.onEnter?.(() => n++)(e); return n; };
  eq(presses({ key: "Enter", keyCode: 13, nativeEvent: { isComposing: false } }), 1, "a plain Enter submits");
  eq(presses({ key: "Enter", keyCode: 229, nativeEvent: { isComposing: true } }), 0, "Enter that accepts a conversion does not");
  eq(presses({ key: "Enter", keyCode: 229, nativeEvent: { isComposing: false } }), 0, "nor in Safari, which ends the composition first");
  eq(presses({ key: "a", keyCode: 65, nativeEvent: { isComposing: false } }), 0, "other keys do nothing");

  const files = readdirSync(new URL("../src/", import.meta.url)).filter((f) => f.endsWith(".jsx"));
  const handlers = files.flatMap((f) =>
    [...readFileSync(new URL("../src/" + f, import.meta.url), "utf8").matchAll(/onKeyDown=\{([^\n]{0,60})/g)].map((m) => [f, m[1]]));
  eq(handlers.length >= 3, true, "found the text fields that submit on Enter");
  for (const [f, code] of handlers) eq(code.startsWith("onEnter("), true, `${f} · "${code}" goes through onEnter`);
}

/* ---------------- words ---------------- */
group("a word, read aloud");
/* On screen a word is chopped into columns so the furigana sits over its kanji.
   Read in that order it comes out as た・食・べる. */
for (const mode of ["furigana", "kanji", "kana"]) {
  const html = draw(ui.Word, { text: "食べる", kana: "たべる", mode });
  eq(heard(html), mode === "kana" ? "たべる" : "食べる", `${mode} · a word is heard once, whole`);
  eq(texts(html).filter((t) => !hidden(t)).length, 1, `${mode} · and in one piece`);
}

/* ---------------- rows ---------------- */
group("rows without a mouse");
const buttons = (html) => [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => ({ attrs: m[1], says: heard(m[2]) }));
{
  const vocab = draw(VocabView, {
    words: deck, scopedCount: deck.length, script: "furigana", settings: DEFAULTS, stats, onOpen: noop, onAdd: noop, onDelete: noop,
  });
  const named = buttons(vocab).filter((b) => /kd-open/.test(b.attrs)).map((b) => b.says);
  eq(named.join(), deck.map((w) => w.word).join(), "every vocabulary row has a button named by its word");
  eq(/<button[^>]*>(?:(?!<\/button>)[\s\S])*<button/.test(vocab), false, "no button sits inside another");

  if (!ui.DeckRow) eq("missing", "DeckRow", "the deck row is a component that can be drawn");
  else {
    const row = (on) => draw(ui.DeckRow, { word: deck[0], on, script: "furigana", onOpen: noop, onDelete: noop });
    const opens = (html) => buttons(html).filter((b) => /kd-open/.test(b.attrs));
    eq(opens(row(false)).map((b) => b.says).join(), "食べる", "a deck row has a button named by its word");
    eq(/aria-current="true"/.test(opens(row(true))[0]?.attrs), true, "the selected row says so");
    eq(/aria-current/.test(opens(row(false))[0]?.attrs), false, "and only the selected row");
    eq(/title="Delete 食べる"/.test(row(false)), true, "its delete button still names the word");
    eq(/<button[^>]*>(?:(?!<\/button>)[\s\S])*<button/.test(row(false)), false, "no button sits inside another");
    languages(row(true), "deck row");
  }
}

/* ---------------- long dialogs ---------------- */
group("long dialogs open at the top");
/* Their button is at the bottom and takes the focus. `autofocus` scrolls to what it
   focuses, so on a phone a long list opened at its end with the first items gone. */
{
  const { CHANGELOG } = await load("changelog.js");
  const long = {
    "what's new": draw(ui.WhatsNew, { version: "9.9.9", entries: CHANGELOG, onClose: noop }),
    brief: draw(ui.Brief, { days: [{ day: 1, label: "Today", words: deck }], count: deck.length, script: "kana", stats, onDrill: noop, onClose: noop }),
  };
  for (const [name, html] of Object.entries(long)) eq(/<button[^>]* autofocus/i.test(html), false, `${name} · nothing scrolls it on opening`);
}

/* ---------------- contrast ---------------- */
group("contrast");
/* 3:1 is the WCAG floor for an icon that means something. */
{
  const { THEME_CSS } = await load("theme.js");
  const { APP_CSS } = await load("app-css.js");
  const palettes = {
    light: THEME_CSS.slice(0, THEME_CSS.indexOf("@media")),
    dark: THEME_CSS.slice(THEME_CSS.indexOf('[data-theme="dark"]')),
  };
  const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const icon = APP_CSS.match(/\.kd-del \{ color: var\((--[\w-]+)\)/)[1];
  for (const [name, css] of Object.entries(palettes)) {
    const hex = (v) => css.match(new RegExp(v + ": (#[0-9a-f]{6})"))[1];
    for (const ground of ["--panel", "--panel-alt"]) {
      const r = ratio(hex(icon), hex(ground));
      eq(r >= 3, true, `${name} · the delete icon stands out from ${ground} (${r.toFixed(2)}:1)`);
    }
  }
}

/* ---------------- language ---------------- */
group("Japanese is marked as Japanese");
{
  const common = { settings: DEFAULTS, stats, script: "furigana" };
  const forms = deck.map((w) => [w, conjugate(w)]);
  languages(draw(await view("App")), "the app before a deck loads");
  languages(draw(VocabView, { ...common, words: deck, scopedCount: 2, onOpen: noop, onAdd: noop, onDelete: noop }), "vocabulary");
  languages(draw(VocabView, { ...common, words: [], scopedCount: 0, onOpen: noop, onAdd: noop, onDelete: noop }), "empty vocabulary");
  languages(draw(Quiz, { ...common, words: deck, allWords: deck }), "quiz setup");
  languages(draw(Quiz, { ...common, words: [], allWords: [] }), "empty quiz");
  languages(draw(await view("SettingsView"), {
    ...common, onChange: noop, wordCount: 6, formCount: 4, theme: "system", onTheme: noop, onScript: noop,
  }), "settings");
  languages(draw(await view("ProgressView"), { stats, words: deck }), "progress");
  languages(draw(await view("ProgressView"), { stats: EMPTY, words: deck }), "empty progress");
  languages(draw(await view("AddWord"), { onAdd: noop, seed: "" }), "add a word");
  languages(draw(await view("ExamplesPanel"), { ...common, word: deck[5], onSave: noop }), "example sentences");
  languages(draw(await view("ExamplesPanel"), { ...common, word: deck[0], onSave: noop }), "no example sentences");
  for (const w of deck) languages(draw(await view("StackPanel"), { ...common, word: w }), `stack builder · ${w.word}`);

  const FlashCard = await view("FlashCard");
  for (const [w, fs] of forms) for (const f of fs) for (const flipped of [false, true])
    languages(draw(FlashCard, { ...common, word: w, form: f, flipped, onFlip: noop, onGrade: noop }),
      `flash card · ${w.word} · ${f.id} · ${flipped ? "back" : "front"}`);

  /* Every chart is only ever one of several tabs, so the view is drawn once per
     chart through the pieces it is made of. */
  const { CHARTS, chartItems } = await load("charts.js");
  const charts = await load("ChartsView.jsx");
  const ChartQuiz = await view("ChartQuiz");
  languages(draw(charts.default, { audio: true }), "charts");
  if (!charts.Chart) eq("missing", "Chart", "one chart is a component that can be drawn");
  for (const c of CHARTS) {
    if (charts.Chart) languages(draw(charts.Chart, { chart: c, audio: true, quizzing: false, onQuiz: noop }), `chart · ${c.title}`);
    languages(draw(ChartQuiz, { items: chartItems(c), audio: true, onClose: noop }), `chart quiz · ${c.title}`);
  }

  languages(draw(ui.Ladder, { row: "く", active: "き" }), "godan ladder");
  languages(draw(ui.Brief, {
    days: [{ day: 1, label: "Today", words: deck }], count: deck.length, script: "furigana", stats, onDrill: noop, onClose: noop,
  }), "brief");
  const { CHANGELOG } = await load("changelog.js");
  languages(draw(ui.WhatsNew, { version: "9.9.9", entries: CHANGELOG, onClose: noop }), "what's new");
  languages(draw(ui.ConfirmModal, {
    eyebrow: "Remove from vocabulary", stat: "食べる", statLabel: "to eat", body: "Gone.", confirmLabel: "Delete", cancelLabel: "Keep", onConfirm: noop, onCancel: noop,
  }), "confirm deleting a word");

  /* The breakdown's explanations are prose with kana in the middle of it. */
  if (!ui.Mixed) eq("missing", "Mixed", "prose that switches language has a component");
  else {
    const prose = new Set([...Object.values(FORM_HINT), ...forms.flatMap(([, fs]) => fs.flatMap((f) => [f.label, f.note, ...f.segs.flatMap((s) => [s.title, s.body, s.gloss])]))].filter(Boolean));
    for (const p of prose) {
      const html = draw(ui.Mixed, { children: p });
      languages(html, `prose · ${p.slice(0, 40)}`);
      eq(heard(html), p, `prose is unchanged · ${p.slice(0, 40)}`);
    }
  }
}

await vite.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

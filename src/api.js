import { TYPES, toKana, settleKana, sound, GODAN, SURU_GODAN } from "./engine.js";
import { FIRST, IN_KANA } from "./everyday.js";

/* In the Claude artifact these calls needed no credentials. Outside it they do.
   The key is entered in Settings and lives in this browser's localStorage, so it
   is never in the bundle and never leaves the device except in the API call
   itself. VITE_ANTHROPIC_API_KEY still works as a build-time fallback for desktop
   dev. Anyone holding the phone (or its devtools) can still read it — the only
   way to truly hide it is a server proxy that keeps the key server-side. */
const AKEY = "kotoba-api-key-v1";
const MODEL = "claude-sonnet-5-6";

export const getKey = () => localStorage.getItem(AKEY) || import.meta.env?.VITE_ANTHROPIC_API_KEY || "";

export function setKey(v) {
  const k = (v || "").trim();
  if (k) localStorage.setItem(AKEY, k);
  else localStorage.removeItem(AKEY);
}

async function ask(prompt) {
  const API_KEY = getKey();
  if (!API_KEY) {
    throw new Error("No API key. Add one under Settings → API key.");
  }
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": API_KEY,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    /* This model always thinks first, and that counts towards max_tokens, so the
       limit is far above what the answer needs. Low effort keeps the wait short. */
    body: JSON.stringify({ model: MODEL, max_tokens: 16000, output_config: { effort: "low" }, messages: [{ role: "user", content: prompt }] }),
  });
  /* What a retired model answers. The key and the balance are both fine. */
  if (res.status === 404) throw new Error("The Claude model this version uses is no longer available. Update the app.");
  if (!res.ok) throw new Error("API returned " + res.status + ". Check the key and your credit balance.");
  const data = await res.json();
  if (data.stop_reason === "refusal") throw new Error("Claude declined to answer for this word.");
  if (data.stop_reason === "max_tokens") throw new Error("The answer was cut off. Try again.");
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
  try { return JSON.parse(text.replace(/```json|```/g, "").trim()); }
  catch { throw new Error("The answer couldn't be read. Try again."); }
}

const LOOKUP_PROMPT = `You are a Japanese dictionary lookup. The input may be romaji, kana, or kanji.
Reply with ONLY a JSON object. No markdown fences, no preamble:
{"candidates":[{"word":"行く","reading":"いく","meaning":"to go","type":"godan","jlpt":"N5","transitivity":"intransitive","common":true}]}
Rules:
- word: the standard written form, in kanji if the word is normally written that way
- reading: hiragana only (katakana only for loanwords)
- meaning: short English gloss, under 60 characters, senses separated by semicolons
- type: exactly one of godan, ichidan, suru, kuru, i-adj, na-adj, noun
- jlpt: the JLPT level, exactly one of N5, N4, N3, N2, N1 — omit if unsure
- transitivity: exactly one of transitive, intransitive, n/a (use n/a for adjectives and nouns) — omit if unsure
- common: true if the word is in everyday use, false if rare or literary
- If the input is ambiguous (romaji matching several words, e.g. "kaeru"), return up to 3 candidates, most common first
- If you cannot identify it, return {"candidates":[]}
Input: `;

const TRANS = { transitive: "trans", intransitive: "intrans", "n/a": "na" };

/** Keep only values we recognise. An unrecognised tag is dropped rather than stored,
 *  because an absent tag is never used to hide a word but a wrong one would be. */
export function tagsFromLookup(raw) {
  const c = raw && typeof raw === "object" ? raw : {};
  const out = {};
  if (["N5", "N4", "N3", "N2", "N1"].includes(c.jlpt)) out.jlpt = c.jlpt;
  if (TRANS[c.transitivity]) out.trans = TRANS[c.transitivity];
  if (typeof c.common === "boolean") out.common = c.common;
  return out;
}

/** Strip the raw wire tag fields, then re-add only validated ones. A plain merge is not
 *  enough: jlpt and common collide with the wire field names, so an invalid value would
 *  survive and hide the word from every scope with no way to undo it. */
export function candidateWithTags(c) {
  const { jlpt, transitivity, common, trans, ...rest } = c;
  return { ...rest, ...tagsFromLookup({ jlpt, transitivity, common }) };
}

/* ---------- offline dictionary ---------- */
/* JMdict, built into src/dict.json by scripts/build-dict.mjs. Fetched on the first
   lookup rather than imported at the top: it is bigger than the rest of the app
   put together, and a learner drilling forms may never open the add-word panel.
   Vite emits it as its own fingerprinted file, so the service worker caches it
   once and every later lookup is offline and free.

   fetch and not import(): a browser may remember that a module failed to load and
   never ask for it again, and the promise kept here did the same, so one dropped
   connection ended lookup until the page was reloaded. Only a success is kept. */
function download(url) {
  let kept = null;
  return () => (kept ||= fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    })
    .catch(() => {
      kept = null;
      throw new Error("The dictionary didn't download. Check your connection, then look it up again.");
    }));
}
const dict = download(new URL("./dict.json", import.meta.url));

/* The other 196k JMdict entries. Same shape, separate file, and never fetched
   until the common tier comes up empty — it is ten times the size, which is worth
   one wait for a word a learner actually met and is not worth putting in front of
   every lookup. The service worker caches it like any other asset, so the wait
   happens once per device. */
const rareDict = download(new URL("./dict-rare.json", import.meta.url));

/** Start the download when the learner opens the add-word panel rather than when
 *  they hit Look up, so the fetch overlaps with them typing instead of stalling
 *  behind it. Opening the panel is the intent signal — prefetching on load would
 *  spend 600KB of somebody's mobile data on a feature they may never touch. */
export const warmDict = () => { dict().catch(() => { /* the lookup itself will say so */ }); };

const toCandidate = (r, common = true) => ({
  word: r[0],
  reading: r[1],
  meaning: r[2],
  type: r[3],
  ...(r[4] ? { transitivity: r[4] === "trans" ? "transitive" : "intransitive" } : {}),
  common,
});

/* ---------- folding a conjugated query back to the dictionary form ---------- */
/* A learner types the form they heard, and the dictionary holds dictionary forms
   only: `tabemasu` used to match nothing at all, and `itte` matched 一手. Peel a
   known ending off and hand back every stem it could have come from — ます sits on
   the い-stem, so みます → む, while って could be う, つ or る.

   The guesses are deliberately over-generous and unranked, because the dictionary
   is the filter: 食べむ and 行つ are both generated and both die on lookup. That is
   also why there is no ambiguity to resolve here — いって yields 言う and 行く, and
   both of them are real answers.

   The rows come from GODAN rather than a second table, so the vowel shifts and the
   three 音便 can never drift out of step with the forms the engine builds. */
/* Every guess carries the class it implies: って comes off a godan verb, so いって is
   言う and 行く and never いつ, a noun, or いる, which gives いて. That also says what
   may be peeled next. A guess is a dictionary form, and only some endings are one —
   食べさせる is itself an ichidan verb and 食べたい an い-adjective — so さけ can come
   off 咲く, but 咲く is not then read as the adverb of an adjective さい.

   FORM is that second half: the class an ending is a dictionary form of. An ending
   without one closes the word, and is peeled only off the query itself. */
const FORM = { たい: "i-adj", ない: "i-adj", くない: "i-adj", すぎる: "ichidan" };
const ON_I = ["ませんでした", "ましょう", "ませんか", "ません", "ました", "まして", "ます", "たい", "そう", "なさい", "ながら", "すぎる"];
const ON_A = ["なければ", "なくちゃ", "なくて", "なきゃ", "ないで", "なかった", "ない", "ずに"];
const ADJ = ["くありません", "くなかった", "くなければ", "かったです", "かった", "くない", "くて", "ければ", "さそう", "そう", "く"];
/* です is the ます of the noun and な-adjective classes: the politeness sits in the
   copula because the word itself cannot carry it. Same peel, no stem to rebuild. */
const COPULA = ["じゃありませんでした", "ではありませんでした", "じゃありません", "ではありません", "じゃなかった", "ではなかった",
  "じゃない", "ではない", "でした", "だった", "そう", "だ", "で", "に", "な", "の"];
/* These follow anything at all, a finished verb included: 行きたいです, 食べたでしょう. */
const AFTER_ANY = ["でしょう", "だろう", "です", "なら"];
/* する and 来る move their own stem, so no row of GODAN reaches them. */
const IRREGULAR = {
  i: { し: ["する", "suru"], き: ["くる", "kuru"] },
  a: { し: ["する", "suru"], せ: ["する", "suru"], こ: ["くる", "kuru"] },
};
/* The honorific verbs take い where the row says り: くださいます, なさい. Tied to
   their own endings, or 買います would answer with 刈る. */
const HONORIFIC = /(ださ|下さ|なさ|為さ|しゃ|仰|ござ)い$/;
/* What no row can shift, so it swaps whole: ending, what it came off, the class of
   that, and the ending's own FORM. させる appears twice on purpose: 食べさせる is
   ichidan and 勉強させる is する, and which one a query is cannot be read off the
   ending. Both guesses go to the dictionary and it keeps the one that exists. */
const WHOLE = [
  ["られる", "る", "ichidan", "ichidan"], ["させる", "る", "ichidan", "ichidan"], ["れる", "る", "ichidan", "ichidan"],
  ["できる", "する", "suru", "ichidan"], ["される", "する", "suru", "ichidan"], ["させる", "する", "suru", "ichidan"],
  ["こられる", "くる", "kuru", "ichidan"], ["こさせる", "くる", "kuru", "ichidan"], ["これる", "くる", "kuru", "ichidan"],
  ["よう", "る", "ichidan"], ["しよう", "する", "suru"], ["こよう", "くる", "kuru"],
  ["れば", "る", "ichidan"], ["すれば", "する", "suru"], ["くれば", "くる", "kuru"],
  ["ろ", "る", "ichidan"], ["しろ", "する", "suru"], ["こい", "くる", "kuru"], ["来い", "来る", "kuru"],
  ["くれ", "くれる", "ichidan"], ["呉れ", "呉れる", "ichidan"],
  ["て", "る", "ichidan", "te"], ["して", "する", "suru", "te"], ["きて", "くる", "kuru", "te"],
  ["た", "る", "ichidan", "ta"], ["した", "する", "suru", "ta"], ["きた", "くる", "kuru", "ta"],
  /* 問う and 請う keep their う, and 行く and ゆく are the verbs whose て-form ignores
     its own ending. Anchored to the stem on purpose: a blanket って → く would fold
     買って into 書く. */
  ["うて", "う", "godan", "te"], ["うた", "う", "godan", "ta"],
  ["行って", "行く", "godan", "te"], ["いって", "いく", "godan", "te"], ["いって", "ゆく", "godan", "te"],
  ["行った", "行く", "godan", "ta"], ["いった", "いく", "godan", "ta"], ["いった", "ゆく", "godan", "ta"],
  /* た and て carry these, and the next round peels the た or て itself. */
  ["たら", "た", "ta"], ["だら", "だ", "ta"], ["たり", "た", "ta"], ["だり", "だ", "ta"],
  ["ちゃう", "て", "te", "godan"], ["じゃう", "で", "te", "godan"],
  ...["て", "で"].flatMap((te) => [
    ["いる", "ichidan"], ["る", "ichidan"], ["みる", "ichidan"], ["ある", "godan"], ["おく", "godan"], ["しまう", "godan"],
    ["いく", "godan"], ["くる", "kuru"], ["来る", "kuru"], ["ください"], ["下さい"],
  ].map(([aux, form]) => [te + aux, te, "te", form])),
  // ある has no negative but ない
  ["がない", "がある", "godan"], ["がなかった", "がある", "godan"],
];

/** One ending off `text`: [what it came from, the class that would be]. `as` is the
 *  class text itself was guessed to be, or null for the query, which could be any. */
function peelOnce(text, as) {
  const out = [];
  const add = (stem, cls) => {
    out.push([stem, cls]);
    // 来る is written with one stem for its three readings, so it peels like ichidan
    if (cls === "ichidan" && stem.endsWith("来る")) out.push([stem, "kuru"]);
  };
  const may = (form) => as === null || (form !== undefined && as === form);
  const off = (e) => text.slice(0, text.length - e.length);
  const godan = (stem, row) => {
    for (const [u, g] of Object.entries(GODAN)) if (g[row] === stem.slice(-1)) add(stem.slice(0, -1) + u, "godan");
  };
  const ends = (list) => list.filter((e) => text.endsWith(e) && text.length > e.length);
  /* Longest ending first, or ませんでした is read as ました. */
  const onStem = (endings, row) => {
    const [e] = ends(endings);
    if (!e || !may(FORM[e])) return;
    const stem = off(e);
    add(stem + "る", "ichidan");
    godan(stem, row);
    const irr = IRREGULAR[row][stem.slice(-1)];
    if (irr) add(stem.slice(0, -1) + irr[0], irr[1]);
    if (row === "i" && HONORIFIC.test(stem)) add(stem.slice(0, -1) + "る", "godan");
  };
  onStem(ON_I, "i");
  onStem(ON_A, "a");
  /* Passive and causative sit on the あ-row, potential, conditional and imperative on
     the え-row, volitional on the お-row. */
  if (may("ichidan")) {
    for (const e of ends(["れる", "せる"])) godan(off(e), "a");
    for (const e of ends(["る"])) godan(off(e), "e");
  }
  if (as === null) {
    godan(text, "e");
    for (const e of ends(["ば"])) godan(off(e), "e");
    for (const e of ends(["う"])) godan(off(e), "o");
    if (HONORIFIC.test(text)) add(text.slice(0, -1) + "る", "godan");
    for (const e of ends(AFTER_ANY).slice(0, 1)) add(off(e), null);
    for (const e of ends(COPULA).slice(0, 1)) for (const cls of ["noun", "na-adj"]) add(off(e), cls);
  }
  for (const [e, tail, cls, form] of WHOLE)
    if (may(form) && text.endsWith(e)) add(off(e) + tail, cls);
  /* て and た carry the sound change inside the ending itself, so GODAN maps them
     whole rather than by row. */
  for (const [u, g] of Object.entries(GODAN))
    for (const form of ["te", "ta"])
      if (may(form)) for (const e of ends([g[form]])) add(off(e) + u, "godan");
  // 愛する runs half its forms off 愛す, and JMdict lists only 愛する
  if (may("godan") && /[^ま]す$/.test(text) && (!HAN.test(text[text.length - 2]) || SURU_GODAN.includes(text[text.length - 2]))) add(text + "る", "suru");
  /* い-adjectives inflect on their own stem: 高くて, 高かった, 高く → 高い. Every match
     and not just the longest: 少なかった is 少な + かった, うるさそう is うるさ + そう.
     いい does it off another word, よい. */
  for (const e of ends(ADJ)) {
    if (!may(FORM[e])) continue;
    add(off(e) + "い", "i-adj");
    if (/[よ良]$/.test(off(e))) add(off(e).slice(0, -1) + "いい", "i-adj");
  }
  return out;
}

/* A potential, passive or causative is a brand-new ichidan verb — MODS says so with
   `to: "ichidan"` — which is why they stack, and why one peel is not enough:
   食べさせられます unwinds through 食べさせられる and 食べさせる before it reaches
   食べる. Each round only re-expands what the round before it learned, so the set
   converges on its own inside the cap; the cap is there so a peel that feeds itself
   cannot spin. 食べられていました is the four-round case: ている, て, られる.

   Returns text → { class: the round it was reached in }, "any" where です was all
   that came off. */
function deconjugate(...queries) {
  const out = new Map();
  let wave = queries.map((q) => [q, null]);
  for (let round = 1; round <= 5 && wave.length; round++) {
    const next = [];
    for (const [text, as] of wave)
      for (const [stem, cls] of peelOnce(text, as)) {
        const known = out.get(stem) ?? {};
        if ((cls ?? "any") in known) continue;
        out.set(stem, { ...known, [cls ?? "any"]: round });
        next.push([stem, cls]);
      }
    wave = next;
  }
  return out;
}

/* ---------- comparing a query with a row ---------- */
/* One spelling for everything that is only a difference of keyboard: katakana as
   hiragana, Ｔシャツ as tしゃつ, half-width kana as full. */
const flat = (s) => s.normalize("NFKC").toLowerCase()
  .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
/* The long mark is the first thing a learner drops: ramen, takushi. */
const short = (said) => said.replace(/aa|ii|uu|ee|ou/g, (m) => m[0]);

/* Rows a plain === cannot settle: a loanword, or a reading romaji spells two ways
   (つづく is "tsuzuku" and types back as つずく). Worked out once per dictionary, so
   only the first lookup pays for it — and the sound, which is most of the cost, only
   for a row that starts like the query. The rare half has 90,000 of these. */
const ODD = /[ァ-ヶーぢづＡ-Ｚａ-ｚ０-９]/;
const oddRows = new WeakMap();
function odd(rows) {
  if (!oddRows.has(rows)) {
    oddRows.set(rows, rows.map((r) => (ODD.test(r[0]) || ODD.test(r[1]) ? { word: flat(r[0]), reading: flat(r[1]) } : null)));
  }
  return oddRows.get(rows);
}
const initials = new Map();
const initial = (reading) => {
  const head = reading.slice(0, 2);
  if (!initials.has(head)) initials.set(head, sound(head)[0]);
  return initials.get(head);
};

/* A word to offer, spelled the way it is written. Asked for in kanji it answers in
   kanji; otherwise する is する and not 為る. Kanji read in katakana needs no list: it
   means a loanword, and the kanji — 珈琲 — is a curiosity. */
const HAN = /[\u3400-\u9fff々]/;
const LOAN = /^[ァ-ヶー・]+$/;
const spell = (r, q) =>
  HAN.test(r[0]) && !HAN.test(q) && (IN_KANA.has(r[0] + "|" + r[1]) || LOAN.test(r[1])) ? r[1] : r[0];

const EXACT = 0, SAID = 1, FOLDED = 2, SHORT = 3, PREFIX = 4;

/** Japanese in, candidates out, best first: the word as written or read, then one
 *  that sounds the same, then the dictionary form a conjugated query came from, then
 *  a loanword missing its long vowel, then a prefix.
 *  Romaji folds in by running the query through the same kana IME the quiz uses,
 *  so `iku`, `いく` and `行く` all land on 行く.
 *
 *  English in is deliberately not handled here. Matching a gloss is easy; ordering
 *  the matches is not — "quiet" hits 静か, 安静, 穏やか and a dozen others, and
 *  picking the one a learner means needs frequency data that JMdict's nf/news
 *  priority codes carry and the simplified JSON drops. A list that answers "quiet"
 *  without 静か in it looks broken, so English falls through to the model below,
 *  which is good at exactly that fuzziness.
 *
 *  Takes rows rather than reading the dictionary itself so the ranking is
 *  reachable from the test suite without a download. */
export function rankMatches(rows, query, common = true) {
  const typed = query.trim();
  if (!typed) return [];
  const q = flat(typed);
  /* settleKana finalises a trailing bare n — without it `toshokan` converts to
     としょかn and matches nothing. Spaces go first so `benkyou suru` reaches
     べんきょうする. */
  const kana = flat(settleKana(toKana(q.replace(/\s+/g, ""))));
  /* One character prefix-matches half the dictionary. */
  const wantPrefix = q.length >= 2 || kana.length >= 2;

  /* Folded forms are checked against both columns: a kanji query deconjugates to
     a kanji stem (行って → 行く) and a kana one to a reading (いって → いく). */
  const folded = deconjugate(...new Set([q, kana]));
  const roundOf = (text, r) => { const f = folded.get(text); return f && (f[r[3]] ?? f.any); };
  /* Romaji as typed and as the kana keyboard reads it, the way the quiz grades:
     "nn" needs the keyboard, "kyandii" is only right as it stands. A kanji has no
     sound here, and without this 黄昏れる is heard as "reru" and answers レール. */
  const romaji = q.replace(/\s+/g, "").replace(/([aeiou])-/g, "$1$1");
  const said = HAN.test(q) ? [] : [sound(romaji), sound(kana)].filter(Boolean);
  const cut = said.map(short);
  const starts = new Set(said.map((s) => s[0]));

  const hits = [];
  odd(rows).forEach((x, i) => {
    const r = rows[i];
    const word = x ? x.word : r[0];
    const reading = x ? x.reading : r[1];
    const heard = x && starts.has(initial(reading)) ? (x.said ??= sound(r[1])) : null;
    const round = roundOf(word, r) ?? roundOf(reading, r);
    const tier =
      r[0] === typed || word === q || word === kana || reading === kana ? EXACT
      : heard && said.includes(heard) ? SAID
      : round ? FOLDED
      : heard && r[1].includes("ー") && cut.includes(short(heard)) ? SHORT
      : wantPrefix && (word.startsWith(q) || (kana.length >= 2 && reading.startsWith(kana))) ? PREFIX
      : -1;
    if (tier < 0) return;
    hits.push({
      r, tier, reading,
      /* Inside the folded tier the round is itself a ranking: 飲む comes off のみます in
         one peel, and a word that took three is a longer shot than one that took one. */
      round: tier === FOLDED ? round : 0,
      place: FIRST.get(r[0] + "|" + r[1]) ?? 99,
      asTyped: r[0] === typed || r[0] === kana ? 0 : 1,
      noun: r[3] === "noun" ? 1 : 0,
    });
  });
  /* Sort inside each tier, never across, so an exact reading always outranks a
     prefix. Within a tier the dictionary's own order is meaningless — 幾 precedes
     行く for いく purely by entry id — so the everyday word goes first, then the
     spelling that was typed, and then, this being a conjugation drill, the word you
     can take apart. */
  hits.sort((a, b) => a.tier - b.tier || a.round - b.round || a.place - b.place || a.asTyped - b.asTyped || a.noun - b.noun);

  /* 会う, 逢う and 遭う are one entry in three spellings: one answer, and past the
     exact matches one reading of it too, or いって offers 行く again as ゆく. The
     looser tiers are held to one row per meaning. Guesses only fill the list up to
     three; every word the dictionary can stand behind is offered, however many share
     a reading.

     sure marks those. The prefix tier is the only guess, and lookupWord reads the
     flag to decide whether it still has a question worth spending the model on. */
  const seen = new Set();
  const out = [];
  for (const { r, tier, reading } of hits) {
    const gist = r.slice(2).join("|");
    if (seen.has(reading + "|" + gist) || (tier >= FOLDED && seen.has(r[0] + "|" + gist)) || (tier >= SHORT && seen.has(gist))) continue;
    if (tier === PREFIX && out.length >= 3) break;
    seen.add(reading + "|" + gist).add(r[0] + "|" + gist).add(gist);
    out.push({ ...candidateWithTags(toCandidate(r, common)), word: spell(r, typed), sure: tier < PREFIX });
  }
  return out;
}

/* Common first, then the rare half — and only if the common half had nothing it
   could stand behind, so the big chunk stays unfetched for every ordinary lookup.
   A prefix guess off the common tier is still worth keeping when the rare tier has
   no better answer: it is the one a learner is likelier to have meant. */
async function lookupLocal(query) {
  const hits = rankMatches(await dict(), query);
  if (hits.some((c) => c.sure)) return hits;
  const rare = rankMatches(await rareDict(), query, false);
  return rare.some((c) => c.sure) || !hits.length ? rare : hits;
}

/** The dictionary first — it is offline, exact, and needs no key. The model only
 *  sees what the common subset does not carry, and only when a key exists; with no
 *  key an unknown word falls through to the add-word form, which is where it would
 *  have ended up anyway. */
export async function lookupWord(query) {
  const local = await lookupLocal(query);
  /* Only an exact or deconjugated hit settles it. A prefix hit used to settle it
     too, which is how 行って answered 行ってきます and the model was never asked. */
  if (local.some((c) => c.sure)) return local;
  if (!getKey()) return local;
  const parsed = await ask(LOOKUP_PROMPT + query);
  const remote = (parsed.candidates || [])
    .filter((c) => c && c.word && c.reading && TYPES.some((t) => t.id === c.type))
    .slice(0, 3)
    .map(candidateWithTags);
  return remote.length ? remote : local;
}

export async function fetchExamples(w) {
  const parsed = await ask(`Give 3 short natural Japanese example sentences using ${w.word} (${w.reading}), meaning "${w.meaning || "?"}".
Use a DIFFERENT conjugated form of the word in each one, varying tense and politeness.
Reply with ONLY a JSON object, no markdown fences:
{"examples":[{"ja":"明日学校に行きます。","kana":"あしたがっこうにいきます。","en":"I will go to school tomorrow."}]}
- ja: the sentence written normally, with kanji, under 12 words
- kana: the SAME sentence written entirely in hiragana/katakana
- en: a natural English translation`);
  return (parsed.examples || []).filter((e) => e && e.ja && e.kana).slice(0, 3);
}

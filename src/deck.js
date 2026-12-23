/* The deck as it is stored: what counts as an entry, and what to do with a deck
   that will not read back. Pure — the store is passed in, so every rule here is
   reachable from test/engine.test.mjs. Stored values and import files go through
   the same gate, because either one can hold anything. */
import { TYPES, detectType } from "./engine.js";
import { JLPT } from "./settings.js";
import { KEY, DKEY } from "./storage.js";

const text = (v) => (typeof v === "string" ? v.trim() : "");

/* 作る and 刷る used to be detected as 来る and する verbs, on the sound of their
   last two kana, and decks still hold them that way. Those two classes are never a
   judgement call, so they are put right on the way in; every other class stands,
   since the learner may have chosen it. */
function classOf(type, word, reading) {
  if (!TYPES.some((t) => t.id === type)) return detectType(word, reading);
  return type === "kuru" || type === "suru" ? detectType(word, reading) : type;
}

/** One entry with only the fields the app knows, each of them the right shape.
 *  null when there is no word to show. */
function cleanWord(w) {
  const word = w && typeof w === "object" ? text(w.word) : "";
  if (!word) return null;
  const reading = text(w.reading) || word;
  const examples = (Array.isArray(w.examples) ? w.examples : [])
    .filter((e) => e && text(e.ja) && text(e.kana))
    .slice(0, 5)
    .map((e) => ({ ja: e.ja, kana: e.kana, en: text(e.en) }));
  return {
    ...(text(w.id) ? { id: w.id } : {}),
    word,
    reading,
    meaning: text(w.meaning),
    type: classOf(w.type, word, reading),
    ...(JLPT.includes(w.jlpt) ? { jlpt: w.jlpt } : {}),
    ...(["trans", "intrans", "na"].includes(w.trans) ? { trans: w.trans } : {}),
    ...(typeof w.common === "boolean" ? { common: w.common } : {}),
    ...(Number(w.addedAt) ? { addedAt: Number(w.addedAt) } : {}),
    ...(examples.length ? { examples } : {}),
  };
}

/** Every whole entry in a deck that no longer parses. A cut-off write loses the
 *  entry it stopped in, not the hundred before it. */
function salvage(raw) {
  const out = [];
  let depth = 0, start = 0, quoted = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (quoted) {
      if (c === "\\") i += 1;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{") { if (depth === 0) start = i; depth += 1; }
    else if (c === "}" && depth > 0) {
      depth -= 1;
      if (depth === 0) try { out.push(JSON.parse(raw.slice(start, i + 1))); } catch { /* not an entry */ }
    }
  }
  return out;
}

/** Load the deck.
 *  words    the entries, or null if this device has never stored a deck — the only
 *           case that gets the starter words. An emptied deck is a real deck.
 *  damaged  the original text of a deck that did not read back whole, kept under
 *           its own key until the learner has dealt with it.
 *  canSave  false when saving would overwrite something not safely copied. */
function readDeck(store) {
  let raw, kept;
  try {
    raw = store.getItem(KEY);
    kept = store.getItem(DKEY);
  } catch {
    return { words: null, damaged: null, canSave: false };
  }
  if (raw === null) return { words: null, damaged: kept, canSave: true };

  let list = null;
  try { list = JSON.parse(raw); } catch { /* cut off or scrambled — salvaged below */ }
  const whole = Array.isArray(list);
  const words = (whole ? list : salvage(raw)).map(cleanWord).filter(Boolean)
    .map((w, i) => (w.id ? w : { id: "r" + Date.now() + "-" + i, ...w }));
  if (whole && words.length === list.length) return { words, damaged: kept, canSave: true };

  const copy = !kept ? raw : kept.includes(raw) ? kept : kept + "\n" + raw;
  try { store.setItem(DKEY, copy); } catch { return { words, damaged: copy, canSave: false }; }
  return { words, damaged: copy, canSave: true };
}

/** What Export writes and Copy JSON copies. */
const deckFile = (words, stats) =>
  JSON.stringify({ format: "kotoba-deck", version: 1, exportedAt: new Date().toISOString(), words, stats }, null, 2);

export { cleanWord, salvage, readDeck, deckFile };

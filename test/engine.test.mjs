/* Regression suite for the conjugation engine.
   No framework: node test/engine.test.mjs  (or: npm test)
   Every case here corresponds to a bug that actually occurred during
   development, so deleting one is how a fixed bug comes back. */
import { readFileSync, readdirSync } from "node:fs";
import {
  romaji, toKana, settleKana, conjugate, detectType,
  stackInit, stackApply, stackMods, answerMatches, columns, formText, formKana, meaningItems, cardItems,
  teRule, SEED, TYPES, GODAN,
} from "../src/engine.js";
import { allForms, DEFAULTS, PRESETS, applyPreset, mergeSettings, visibleForms, visibleMods, wordInScope, contentOf, isContentPatch, sameContent } from "../src/settings.js";
import { tagsFromLookup, candidateWithTags, rankMatches, lookupWord, fetchExamples } from "../src/api.js";
import { FIRST, IN_KANA } from "../src/everyday.js";
import { CHARTS, GAP, GROUPS, cell, chartItems, quizQueue, read as chartRomaji } from "../src/charts.js";
import { EMPTY, MEANING, wordKey, record, statFor, ruleKey, byRule, wordAccuracy, totals, mergeStats, mergeStored } from "../src/stats.js";
import { newSince, briefCount } from "../src/brief.js";
import { cleanWord, salvage, readDeck } from "../src/deck.js";
import { CHANGELOG } from "../src/changelog.js";

let pass = 0, fail = 0;
const eq = (got, want, label) => {
  if (got === want) { pass++; return; }
  fail++;
  console.log(`  FAIL ${label}\n       got  ${got}\n       want ${want}`);
};
const W = (word, reading, type) => ({ word, reading, type });
const group = (name) => console.log("\n" + name);

/* ---------------- conjugation ---------------- */
group("conjugation");
const form = (w, id) => {
  const f = conjugate(w).find((x) => x.id === id);
  return f ? formText(f) : "(missing)";
};
// 行く is the one irregular て-form in the godan class
eq(form(W("行く", "いく", "godan"), "te"), "行って", "行く te-form is 行って, not 行いて");
eq(form(W("書く", "かく", "godan"), "te"), "書いて", "regular く verb keeps いて");
eq(form(W("泳ぐ", "およぐ", "godan"), "te"), "泳いで", "ぐ voices to いで");
eq(form(W("飲む", "のむ", "godan"), "te"), "飲んで", "む goes nasal");
eq(form(W("買う", "かう", "godan"), "nai"), "買わない", "う takes わ, not あ");
eq(form(W("いい", "いい", "i-adj"), "ta"), "よかった", "いい borrows 良い");
eq(form(W("勉強する", "べんきょうする", "suru"), "pot"), "勉強できる", "する potential is できる");
eq(form(W("来る", "くる", "kuru"), "imp"), "来い", "来る imperative is 来い, not 来ろ");

/* ---------------- irregular conjugation ---------------- */
group("irregular conjugation");
/* The words the regular rules get wrong. Reading as well as spelling, because the
   compound 来る verbs were right in kanji and wrong in furigana. */
const irregular = (word, reading, type, forms) => {
  const w = W(word, reading, type);
  for (const [id, want] of Object.entries(forms)) {
    const f = conjugate(w).find((x) => x.id === id);
    eq(f ? formText(f) + " " + formKana(f) : "(missing)", want, `${word} (${reading}) · ${id}`);
  }
};
const lacks = (word, reading, type, ids) => {
  const have = conjugate(W(word, reading, type)).map((f) => f.id);
  for (const id of ids) eq(have.includes(id), false, `${word} has no ${id} form`);
};

// ある has no ない form of its own, and none of the derived verbs exist.
irregular("ある", "ある", "godan", { nai: "ない ない", nakatta: "なかった なかった", masu: "あります あります", te: "あって あって", ba: "あれば あれば" });
irregular("有る", "ある", "godan", { nai: "ない ない", masen: "有りません ありません" });
irregular("人気がある", "にんきがある", "godan", { nai: "人気がない にんきがない", nakatta: "人気がなかった にんきがなかった" });
lacks("ある", "ある", "godan", ["teiru", "teimasu", "pot", "pass", "caus"]);

// The honorifics take い where every other る verb takes り — but only before ます.
irregular("下さる", "くださる", "godan", { masu: "下さいます くださいます", mashita: "下さいました くださいました", imp: "下さい ください", nai: "下さらない くださらない", te: "下さって くださって" });
irregular("いらっしゃる", "いらっしゃる", "godan", { masu: "いらっしゃいます いらっしゃいます", masen: "いらっしゃいません いらっしゃいません", imp: "いらっしゃい いらっしゃい", tai: "いらっしゃりたい いらっしゃりたい" });
irregular("為さる", "なさる", "godan", { masu: "為さいます なさいます", imp: "為さい なさい" });
irregular("仰る", "おっしゃる", "godan", { mashou: "仰いましょう おっしゃいましょう", masendeshita: "仰いませんでした おっしゃいませんでした" });
irregular("御座る", "ござる", "godan", { masu: "御座います ございます" });
irregular("帰る", "かえる", "godan", { masu: "帰ります かえります", imp: "帰れ かえれ" });

// 問う and 請う keep their う; 行く read ゆく still says いって.
irregular("問う", "とう", "godan", { te: "問うて とうて", ta: "問うた とうた", teiru: "問うている とうている", nai: "問わない とわない" });
irregular("請う", "こう", "godan", { te: "請うて こうて" });
irregular("思う", "おもう", "godan", { te: "思って おもって" });
irregular("行く", "ゆく", "godan", { te: "行って いって", ta: "行った いった", masu: "行きます ゆきます", nai: "行かない ゆかない" });
irregular("連れてゆく", "つれてゆく", "godan", { te: "連れていって つれていって" });

// くれる drops its ろ. 暮れる and 遅れる do not.
irregular("くれる", "くれる", "ichidan", { imp: "くれ くれ", nai: "くれない くれない" });
irregular("呉れる", "くれる", "ichidan", { imp: "呉れ くれ" });
irregular("暮れる", "くれる", "ichidan", { imp: "暮れろ くれろ" });
irregular("おくれる", "おくれる", "ichidan", { imp: "おくれろ おくれろ" });

// A compound 来る verb used to lose everything in front of the くる.
irregular("持ってくる", "もってくる", "kuru", { dict: "持ってくる もってくる", masu: "持ってきます もってきます", nai: "持ってこない もってこない", te: "持ってきて もってきて", imp: "持ってこい もってこい", ba: "持ってくれば もってくれば" });
irregular("連れて来る", "つれてくる", "kuru", { dict: "連れて来る つれてくる", masu: "連れて来ます つれてきます", nai: "連れて来ない つれてこない" });
irregular("来る", "くる", "kuru", { masu: "来ます きます", teimasu: "来ています きています" });
irregular("くる", "くる", "kuru", { nai: "こない こない" });

irregular("勉強する", "べんきょうする", "suru", { teimasu: "勉強しています べんきょうしています" });
// 愛する went godan everywhere but the dictionary form; 接する did not, and neither says できる.
irregular("愛する", "あいする", "suru", { dict: "愛する あいする", nai: "愛さない あいさない", nakatta: "愛さなかった あいさなかった", vol: "愛そう あいそう", imp: "愛せ あいせ", pot: "愛せる あいせる", masu: "愛します あいします", te: "愛して あいして", ba: "愛すれば あいすれば", pass: "愛される あいされる", caus: "愛させる あいさせる" });
irregular("接する", "せっする", "suru", { nai: "接しない せっしない", vol: "接しよう せっしよう" });
lacks("接する", "せっする", "suru", ["pot"]);
irregular("恋する", "こいする", "suru", { nai: "恋しない こいしない", pot: "恋できる こいできる" });

// いい borrows よ inside a longer adjective too. かわいい only looks like one.
irregular("いい", "いい", "i-adj", { dict: "いい いい", nai: "よくない よくない", sou: "よさそう よさそう", adv: "よく よく" });
irregular("良い", "よい", "i-adj", { sou: "良さそう よさそう", ta: "良かった よかった" });
irregular("良い", "いい", "i-adj", { dict: "良い いい", nai: "良くない よくない" });
irregular("格好いい", "かっこいい", "i-adj", { dict: "格好いい かっこいい", nai: "格好よくない かっこよくない", ta: "格好よかった かっこよかった", te: "格好よくて かっこよくて", desu: "格好いいです かっこいいです", sou: "格好よさそう かっこよさそう" });
irregular("かっこいい", "かっこいい", "i-adj", { nai: "かっこよくない かっこよくない" });
irregular("気持ち良い", "きもちいい", "i-adj", { nai: "気持ち良くない きもちよくない" });
irregular("心地よい", "ここちよい", "i-adj", { sou: "心地よさそう ここちよさそう" });
irregular("可愛い", "かわいい", "i-adj", { nai: "可愛くない かわいくない", sou: "可愛そう かわいそう" });
irregular("かわいい", "かわいい", "i-adj", { nai: "かわいくない かわいくない" });
irregular("強い", "つよい", "i-adj", { sou: "強そう つよそう" });
irregular("つよい", "つよい", "i-adj", { sou: "つよそう つよそう" });
// ない takes さ before そう when it is the word 無い, not when it is only an ending.
irregular("ない", "ない", "i-adj", { sou: "なさそう なさそう", ta: "なかった なかった" });
irregular("無い", "ない", "i-adj", { sou: "無さそう なさそう" });
irregular("仕方ない", "しかたない", "i-adj", { sou: "仕方なさそう しかたなさそう" });
irregular("危ない", "あぶない", "i-adj", { sou: "危なそう あぶなそう" });
irregular("少ない", "すくない", "i-adj", { sou: "少なそう すくなそう" });

/* ---------------- word class detection ---------------- */
group("class detection");
eq(detectType("学生", "がくせい"), "noun", "kanji-final word is not an い-adjective");
eq(detectType("高い", "たかい"), "i-adj", "trailing kana い means い-adjective");
eq(detectType("帰る", "かえる"), "godan", "帰る is godan despite the える ending");
eq(detectType("食べる", "たべる"), "ichidan", "食べる is ichidan");
/* Ending in the sound くる or する is not being 来る or する: 作る went into decks as
   an irregular verb and came out as 作ない. */
const detects = (want, ...list) => {
  for (const [word, reading] of list) eq(detectType(word, reading), want, `${word} (${reading}) is ${want}`);
};
detects("godan", ["作る", "つくる"], ["送る", "おくる"], ["贈る", "おくる"], ["繰る", "くる"], ["つくる", "つくる"], ["おくる", "おくる"],
  ["刷る", "する"], ["擦る", "こする"], ["こする", "こする"], ["揺する", "ゆする"]);
detects("kuru", ["来る", "くる"], ["くる", "くる"], ["来る", ""], ["持ってくる", "もってくる"], ["連れて来る", "つれてくる"], ["もってくる", "もってくる"]);
detects("suru", ["する", "する"], ["勉強する", "べんきょうする"], ["愛する", "あいする"]);
// The kanji settles what the reading alone cannot: 着る and 切る are both きる.
detects("ichidan", ["着る", "きる"], ["変える", "かえる"], ["閉める", "しめる"], ["見る", "みる"], ["寝る", "ねる"], ["出来る", "できる"],
  ["信じる", "しんじる"], ["いる", "いる"], ["居る", "いる"], ["しめる", "しめる"]);
detects("godan", ["切る", "きる"], ["要る", "いる"], ["湿る", "しめる"], ["練る", "ねる"], ["混じる", "まじる"], ["遮る", "さえぎる"], ["返る", "かえる"], ["しゃべる", "しゃべる"]);
// Nothing in the spelling makes テレビ a な-adjective, and no い-adjective ends えい.
detects("noun", ["テレビ", "テレビ"], ["りんご", "りんご"], ["コーヒー", "コーヒー"], ["せんせい", "せんせい"], ["とけい", "とけい"]);
detects("na-adj", ["静か", "しずか"], ["賑やか", "にぎやか"], ["きれい", "きれい"], ["嫌い", "きらい"], ["きらい", "きらい"]);
detects("i-adj", ["かわいい", "かわいい"], ["いい", "いい"], ["おもしろい", "おもしろい"]);

/* ---------------- furigana alignment ---------------- */
group("furigana");
const cols = (t, k) => columns(t, k, "furigana").map((c) => (c.ruby ? `${c.base}(${c.ruby})` : c.base)).join("");
eq(cols("食べ", "たべ"), "食(た)べ", "ruby sits on the kanji only");
eq(cols("お茶", "おちゃ"), "お茶(ちゃ)", "leading kana is peeled off too");
eq(cols("静か", "しずか"), "静(しず)か", "trailing kana is peeled off");

/* ---------------- kana IME ---------------- */
group("kana IME");
eq(toKana("itte"), "いって", "gemination");
eq(toKana("nonde"), "のんで", "n before a consonant");
eq(toKana("konnichi"), "こんにち", "nn consumes one n, not two");
eq(toKana("nya"), "にゃ", "digraph beats the n rule");
eq(toKana("na"), "な", "a lone n must stay pending");
eq(settleKana("ikimasen"), "いきません", "trailing n settles on submit");
eq(toKana("tabesaseraretakunakatta"), "たべさせられたくなかった", "long input");

/* ---------------- stacked forms ---------------- */
group("stacked forms");
const chain = (w, ...mods) => {
  let st = stackInit(w);
  for (const m of mods) st = stackApply(st, m);
  return st;
};
eq(chain(W("食べる", "たべる", "ichidan"), "caus", "pass", "tai", "neg", "past").segs.map((s) => s.text).join(""),
   "食べさせられたくなかった", "five modifiers compose");
eq(chain(W("食べる", "たべる", "ichidan"), "caus", "pass", "tai", "neg", "past").segs.length,
   8, "every morpheme keeps its own segment");
eq(chain(W("来る", "くる", "kuru"), "prog", "polite").segs.map((s) => s.kana).join(""),
   "きています", "来る shifts its reading under inflection");
eq(chain(W("いい", "いい", "i-adj"), "neg", "past").segs.map((s) => s.text).join(""),
   "よくなかった", "いい substitutes よ when it inflects");
eq(chain(W("勉強する", "べんきょうする", "suru"), "pot", "neg", "polite").segs.map((s) => s.text).join(""),
   "勉強できないです", "suru potential then adjective inflection");
eq(chain(W("高い", "たかい", "i-adj"), "polite").segs.map((s) => s.text).join(""),
   "高いです", "い-adjective keeps its い before です");
eq(chain(W("行く", "いく", "godan"), "polite").cls, "closed", "ます closes the chain");
/* The builder draws on the same irregular rules as the form table. When it had
   its own copy, a word could be right in one panel and wrong in the other. */
const built = (st) => st.segs.map((s) => s.text).join("") + " " + st.segs.map((s) => s.kana).join("");
eq(built(chain(W("ある", "ある", "godan"), "neg", "past")), "なかった なかった", "ある negates to bare ない");
eq(built(chain(W("持ってくる", "もってくる", "kuru"), "neg")), "持ってこない もってこない", "a compound 来る keeps its prefix");
eq(built(chain(W("いらっしゃる", "いらっしゃる", "godan"), "polite")), "いらっしゃいます いらっしゃいます", "honorific ます");
eq(built(chain(W("問う", "とう", "godan"), "te")), "問うて とうて", "問う keeps its う");
eq(built(chain(W("行く", "ゆく", "godan"), "past")), "行った いった", "ゆく goes back to い");
eq(built(chain(W("愛する", "あいする", "suru"), "neg")), "愛さない あいさない", "愛する negates like a godan verb");
eq(built(chain(W("格好いい", "かっこいい", "i-adj"), "neg", "past")), "格好よくなかった かっこよくなかった", "よ survives inside a compound");
// A modifier that would repeat itself is not on offer: no 食べていている, no 食べられられる.
const offers = (w, ...mods) => stackMods(chain(w, ...mods)).map((m) => m.id);
const eatV = W("食べる", "たべる", "ichidan");
eq(offers(eatV).join(), "caus,pass,pot,prog,tai,neg,past,polite,te", "a bare verb takes everything");
eq(offers(eatV, "prog").includes("prog"), false, "no 食べていている");
eq(offers(eatV, "pot").some((m) => ["caus", "pass", "pot", "tai"].includes(m)), false, "nothing derived sits on a potential");
eq(offers(eatV, "pass").some((m) => ["caus", "pass", "pot"].includes(m)), false, "no 食べられられる");
eq(offers(eatV, "caus").includes("pass"), true, "食べさせられる is real");
eq(offers(eatV, "caus", "pass").includes("tai"), true, "and so is 食べさせられたい");
eq(offers(W("ある", "ある", "godan")).join(), "tai,neg,past,polite,te", "ある has no derived verbs to stack");
eq(built(chain(eatV, "prog", "prog")), "食べている たべている", "applying one anyway changes nothing");

/* ---------------- answer matching ---------------- */
group("answer matching");
const te = conjugate(W("行く", "いく", "godan")).find((f) => f.id === "te");
for (const good of ["行って", "いって", "itte", " ITTE "])
  eq(answerMatches(good, te), true, `accepts ${good.trim()}`);
for (const bad of ["iite", "いいて", "ite"])
  eq(answerMatches(bad, te), false, `rejects ${bad} (the regular-but-wrong form)`);
const takakatta = conjugate(W("高い", "たかい", "i-adj")).find((f) => f.id === "ta");
eq(answerMatches("takakatta", takakatta), true, "lenient romanisation");
eq(answerMatches("takakata", takakatta), false, "gemination is not collapsed");
const hanasu = conjugate(W("話す", "はなす", "godan")).find((f) => f.id === "masu");
eq(answerMatches("hanasimasu", hanasu), true, "si and shi both accepted");

/* A long vowel is part of the answer. These all used to be marked right. */
const graded = (word, reading, type, id, ok, ...answers) => {
  const f = conjugate(W(word, reading, type)).find((x) => x.id === id);
  for (const x of answers) eq(answerMatches(x, f), ok, `${ok ? "accepts" : "rejects"} ${x} for ${formText(f)}`);
};
graded("聞く", "きく", "godan", "te", false, "きて", "kite");
graded("聞く", "きく", "godan", "te", true, "きいて", "kiite", "聞いて", "kīte");
graded("聞く", "きく", "godan", "ta", false, "きた");
graded("飲む", "のむ", "godan", "vol", false, "のも", "nomo");
graded("飲む", "のむ", "godan", "vol", true, "のもう", "nomou", "nomō", "nomoo");
graded("食べる", "たべる", "ichidan", "vol", false, "たべよ");
graded("飲む", "のむ", "godan", "mashou", false, "のみましょ");
graded("大きい", "おおきい", "i-adj", "dict", false, "おき", "おおき");
graded("大きい", "おおきい", "i-adj", "dict", true, "おおきい", "ookii", "ōkii");
// A katakana long mark is the vowel it lengthens, however it was typed.
graded("ビール", "ビール", "noun", "desu", true, "ビールです", "びいるです", "bi-rudesu", "biirudesu");
graded("ビール", "ビール", "noun", "desu", false, "びるです");
graded("コーヒー", "コーヒー", "noun", "da", true, "こーひーだ", "koohiida", "kōhīda");
graded("パーティー", "パーティー", "noun", "da", true, "pa-ti-da");
/* The romaji under a word is what a learner copies, so it has to spell the long
   vowel out: ビール shown as "biru" was the reading of ビル. */
eq(romaji("ビール"), "biiru", "ー is written as the vowel it holds");
eq(romaji("コーヒー"), "koohii", "after either vowel");
for (const [word, type] of [["ビール", "noun"], ["コーヒー", "noun"], ["パーティー", "noun"], ["キャンディー", "noun"], ["食べる", "ichidan"]])
  for (const f of conjugate(W(word, word === "食べる" ? "たべる" : word, type)))
    eq(answerMatches(romaji(formKana(f)), f), true, `the app's own romaji for ${formText(f)} is a right answer`);
// ではない is the form じゃない is short for. Marking it wrong teaches the reverse.
graded("静か", "しずか", "na-adj", "janai", true, "静かじゃない", "静かではない", "しずかではない", "shizukadehanai", "shizukadewanai");
graded("静か", "しずか", "na-adj", "jaarimasen", true, "静かではありません", "静かじゃないです", "静かではないです", "shizukadewaarimasen");
graded("静か", "しずか", "na-adj", "janai", false, "静かじゃなかった", "静かくない", "静かではありません");
graded("高い", "たかい", "i-adj", "kunaidesu", true, "高くないです", "高くありません", "takakuarimasen");
graded("高い", "たかい", "i-adj", "nai", false, "高くありません");

/* ---------------- homographs ---------------- */
group("homographs");
// An ichidan potential and passive are the same string. Quiz distractors must be
// filtered by answer text, not by form id, or a correct answer scores as wrong.
const tf = conjugate(W("食べる", "たべる", "ichidan"));
eq(formText(tf.find((f) => f.id === "pot")), formText(tf.find((f) => f.id === "pass")),
   "食べられる is both potential and passive");

/* ---------------- learning settings ---------------- */
group("learning settings");
// DEFAULTS and the Beginner preset must be the same place. Two separately-tuned
// lists produce a first run that silently differs from pressing Beginner.
eq(DEFAULTS.formIds.join(","), PRESETS.Beginner.formIds.join(","), "DEFAULTS forms are the Beginner preset");
eq(DEFAULTS.types.length, 7, "Beginner keeps all 7 word classes — narrowing them would drop 静か from the seed deck");
eq(DEFAULTS.commonOnly, false, "nothing is hidden by frequency until asked");
eq(DEFAULTS.show.glosses, true, "display flags default on");

// A preset is content only. Stomping display or frequency preferences is a bug.
const tweaked = { ...DEFAULTS, commonOnly: true, show: { ...DEFAULTS.show, audio: false } };
const after = applyPreset("Everything", tweaked);
eq(after.commonOnly, true, "preset leaves commonOnly alone");
eq(after.show.audio, false, "preset leaves show flags alone");
eq(after.formIds.length > DEFAULTS.formIds.length, true, "Everything widens the form list");

// Custom preset: loads the saved slot, and only claims to be a named preset while
// the screen still matches it.
eq(DEFAULTS.preset, "Beginner", "a first run is on Beginner, not Custom");
eq(sameContent(DEFAULTS.custom, PRESETS.Beginner), true, "an untouched Custom slot is Beginner");
const edited = { ...DEFAULTS, modIds: ["neg"] };
eq(sameContent(edited, edited.custom), false, "an edit differs from the saved slot — Override is offered");
const saved = { ...edited, custom: contentOf(edited) };
eq(sameContent(saved, saved.custom), true, "after Override the slot matches, so it is offered no more");
// Loading Custom must restore content only, never the display preferences.
const loaded = applyPreset("Custom", { ...saved, ...PRESETS.Everything, commonOnly: true });
eq(loaded.modIds.join(","), "neg", "Custom loads the saved content back");
eq(loaded.preset, "Custom", "Custom is the active preset once loaded");
eq(loaded.commonOnly, true, "Custom leaves commonOnly alone, like every other preset");
eq(applyPreset("Everything", saved).custom.modIds.join(","), "neg", "a named preset does not wipe the saved slot");
eq(isContentPatch({ formIds: [] }), true, "a form edit is content");
eq(isContentPatch({ show: {} }) || isContentPatch({ commonOnly: true }), false, "display and frequency are not");

// A partial or junk payload must never yield undefined arrays.
eq(mergeSettings({}).formIds.length, DEFAULTS.formIds.length, "empty stored object falls back to defaults");
eq(mergeSettings({ formIds: ["te"] }).formIds.join(","), "te", "stored value wins");
eq(mergeSettings({ formIds: ["te"] }).types.length, 7, "missing key falls back");
eq(mergeSettings(null).jlpt.length, 2, "null payload falls back");
eq(mergeSettings({ formIds: "nonsense" }).formIds.length, DEFAULTS.formIds.length, "non-array is rejected");
eq(mergeSettings({ show: { audio: false } }).show.glosses, true, "show is merged key-by-key, not replaced");
eq(mergeSettings({ preset: "nonsense" }).preset, "Beginner", "an unknown preset name is rejected");
eq(mergeSettings({ custom: { modIds: ["neg"] } }).custom.formIds.length, DEFAULTS.formIds.length,
   "a half-written Custom slot falls back key-by-key");

// The settings panel is built from this list, so a missing id means a form the
// learner can never turn on.
const AF = allForms();
eq(new Set(AF.map((f) => f.id)).size, AF.length, "allForms has no duplicate ids");
for (const id of ["dict", "nai", "ta", "masu", "te", "pot", "caus", "tai"])
  eq(AF.some((f) => f.id === id), true, `allForms includes the verb form ${id}`);
for (const id of ["desu", "kunaidesu", "kattadesu", "adv", "sou"])
  eq(AF.some((f) => f.id === id), true, `allForms includes the い-adjective form ${id}`);
for (const id of ["da", "janai", "datta", "jaarimasen", "attr", "nara"])
  eq(AF.some((f) => f.id === id), true, `allForms includes the copula form ${id}`);
for (const g of ["Plain", "Polite", "Connective", "Derived"])
  eq(AF.some((f) => f.group === g), true, `allForms spans the ${g} group`);
eq(AF.every((f) => !!f.label), true, "every form carries a label for the settings chip");

// visibleForms, visibleMods, wordInScope
const S = { ...DEFAULTS, formIds: ["dict", "te"], modIds: ["neg"], jlpt: ["N5"], trans: ["trans"], types: DEFAULTS.types };
const iku = conjugate(W("行く", "いく", "godan"));
eq(visibleForms(iku, S).map((f) => f.id).join(","), "dict,te", "visibleForms keeps exactly the enabled ids");
eq(visibleForms(iku, { ...S, formIds: [] }).length, 0, "an empty form list yields nothing to render");
eq(visibleMods(S).map((m) => m.id).join(","), "neg", "visibleMods filters the stack modifiers");

// THE UNKNOWN RULE. An untagged word is what an existing saved deck looks like,
// and it must survive every filter combination — this is why no migration exists.
const bare = { word: "犬", reading: "いぬ", type: "noun" };
eq(wordInScope(bare, S), true, "an untagged word passes a narrow jlpt filter");
eq(wordInScope(bare, { ...S, commonOnly: true }), true, "an untagged word passes commonOnly");
eq(wordInScope(bare, { ...S, trans: [] }), true, "an untagged word passes an empty transitivity filter");
eq(wordInScope(bare, { ...S, jlpt: [] }), true, "an untagged word passes an empty jlpt filter");

// Word class always applies — type is never absent.
eq(wordInScope(bare, { ...S, types: ["godan"] }), false, "word class is filtered strictly");

// jlpt: present must match, absent passes.
eq(wordInScope({ ...bare, jlpt: "N5" }, S), true, "N5 word passes an N5 filter");
eq(wordInScope({ ...bare, jlpt: "N2" }, S), false, "N2 word fails an N5 filter");

// transitivity: only trans/intrans are filtered; "na" and absent always pass.
eq(wordInScope({ ...bare, trans: "trans" }, S), true, "transitive passes when enabled");
eq(wordInScope({ ...bare, trans: "intrans" }, S), false, "intransitive fails when disabled");
eq(wordInScope({ ...bare, trans: "na" }, { ...S, trans: [] }), true, "n/a is never filtered");

// commonOnly hides only an explicit false.
eq(wordInScope({ ...bare, common: false }, { ...S, commonOnly: true }), false, "commonOnly hides a rare word");
eq(wordInScope({ ...bare, common: true }, { ...S, commonOnly: true }), true, "commonOnly keeps a common word");
eq(wordInScope({ ...bare, common: false }, S), true, "a rare word shows when commonOnly is off");

eq(SEED.length, 7, "seed deck still has 7 words");
eq(SEED.every((w) => w.jlpt && w.trans && typeof w.common === "boolean"), true, "every seed word is tagged");
eq(SEED.filter((w) => w.trans === "na").length, 2, "高い and 静か are not verbs, so transitivity is n/a");
eq(SEED.every((w) => wordInScope(w, DEFAULTS)), true, "a first run shows all 7 seed words — none silently vanish");

// A preset that leaves some word class with nothing to show is a blank screen.
for (const name of Object.keys(PRESETS)) {
  const s = applyPreset(name, DEFAULTS);
  for (const t of TYPES.map((x) => x.id)) {
    if (!s.types.includes(t)) continue;
    const rep = { word: "食べる", reading: "たべる", type: t };
    eq(visibleForms(conjugate(rep), s).length > 0, true, `preset ${name} leaves ${t} at least one visible form`);
  }
}

// The loop above passes structurally today: every builder emits dict and te, which
// Beginner enables. This is its negative control — proof the check can detect the
// failure it claims to guard, so the loop is a real forward guard for new presets.
eq(visibleForms(conjugate({ word: "静か", reading: "しずか", type: "na-adj" }),
                { ...DEFAULTS, formIds: ["pot", "caus"] }).length,
   0,
   "a preset with no ids for a class blanks it — what the loop above guards");

// A model can return anything. Storing a guess as fact would let a bad tag hide a
// word the learner added, so anything unrecognised is dropped rather than kept.
eq(JSON.stringify(tagsFromLookup({ jlpt: "N5", transitivity: "transitive", common: true })),
   JSON.stringify({ jlpt: "N5", trans: "trans", common: true }), "valid tags map through");
eq(JSON.stringify(tagsFromLookup({ jlpt: "N9", transitivity: "maybe", common: "yes" })),
   JSON.stringify({}), "unrecognised values are dropped, not stored");
eq(JSON.stringify(tagsFromLookup({})), JSON.stringify({}), "absent tags stay absent");
eq(JSON.stringify(tagsFromLookup(null)), JSON.stringify({}), "a null payload is safe");
eq(tagsFromLookup({ transitivity: "n/a" }).trans, "na", "n/a maps to na");
eq(tagsFromLookup({ transitivity: "intransitive" }).trans, "intrans", "intransitive maps to intrans");

// The validated tags used to be merged OVER the raw candidate, so an invalid jlpt survived
// by key collision and permanently hid the word from every scope. Strip, then re-add.
const badCand = { word: "泳ぐ", reading: "およぐ", meaning: "to swim", type: "godan", jlpt: "N9", transitivity: "maybe", common: "yes" };
eq("jlpt" in candidateWithTags(badCand), false, "an invalid jlpt is stripped, never stored");
eq("common" in candidateWithTags(badCand), false, "an invalid common is stripped");
eq("transitivity" in candidateWithTags(badCand), false, "the raw wire field never survives");
eq(candidateWithTags(badCand).word, "泳ぐ", "non-tag fields are preserved");
eq(candidateWithTags({ ...badCand, jlpt: "N4" }).jlpt, "N4", "a valid jlpt still comes through");
eq("trans" in candidateWithTags({ word: "泳ぐ", reading: "およぐ", type: "godan", trans: "garbage" }), false,
   "a raw internal `trans` key from a lookup is stripped too, not just `transitivity`");

/* ---------------- offline dictionary ---------------- */
group("offline dictionary");
// [word, reading, meaning, type, trans] — the shape scripts/build-dict.mjs writes.
const ROWS = [
  ["行く", "いく", "to go", "godan", "intrans"],
  ["生きる", "いきる", "to live", "ichidan", "intrans"],
  ["医院", "いいん", "clinic; doctor's office", "noun", ""],
  ["図書館", "としょかん", "library", "noun", ""],
  ["静か", "しずか", "quiet; silent", "na-adj", ""],
];
const hits = (q) => rankMatches(ROWS, q).map((c) => c.word);

eq(JSON.stringify(hits("行く")), JSON.stringify(["行く"]), "the written form matches");
eq(JSON.stringify(hits("いく")), JSON.stringify(["行く"]), "the reading matches");
eq(JSON.stringify(hits("iku")), JSON.stringify(["行く"]), "romaji matches through the kana IME");
eq(JSON.stringify(hits("toshokan")), JSON.stringify(["図書館"]), "settleKana finalises a trailing n");
// An exact reading must outrank a prefix, or いく surfaces 生きる ahead of 行く.
eq(hits("いく")[0], "行く", "exact beats prefix");
// English is the model's job — ordering gloss matches needs frequency data JMdict
// simplified drops, and a "quiet" that omits 静か reads as broken.
eq(hits("library").length, 0, "English falls through to the model, not a bad guess");
eq(hits("い")[0], undefined, "a single kana is too short to prefix-match on");
eq(hits("").length, 0, "an empty query matches nothing");
eq(rankMatches(ROWS, "行く")[0].trans, "intrans", "transitivity survives the tag whitelist");
eq("transitivity" in rankMatches(ROWS, "行く")[0], false, "the raw wire field never reaches the deck");
eq(rankMatches(ROWS, "図書館")[0].common, true, "the common subset is flagged common");
eq(rankMatches(ROWS, "いく")[0].sure, true, "an exact hit is one the dictionary stands behind");
eq(rankMatches(ROWS, "いき")[0].sure, false, "a prefix hit is flagged as the guess it is");

/* A learner types the form they heard, not the form JMdict lists. Every case below
   returned nothing (ます) or the wrong entry (て) before the query was folded back
   to a dictionary form. */
const CONJ_ROWS = [
  ["行く", "いく", "to go", "godan", "intrans"],
  ["行う", "おこなう", "to perform", "godan", "trans"],
  ["買う", "かう", "to buy", "godan", "trans"],
  ["書く", "かく", "to write", "godan", "trans"],
  ["待つ", "まつ", "to wait", "godan", "intrans"],
  ["話す", "はなす", "to speak", "godan", "trans"],
  ["飲む", "のむ", "to drink", "godan", "trans"],
  ["食べる", "たべる", "to eat", "ichidan", "trans"],
  ["勉強する", "べんきょうする", "to study", "suru", "trans"],
  ["来る", "くる", "to come", "kuru", "intrans"],
  ["高い", "たかい", "expensive; tall", "i-adj", ""],
  ["静か", "しずか", "quiet; silent", "na-adj", ""],
  ["図書館", "としょかん", "library", "noun", ""],
];
const cj = (q) => rankMatches(CONJ_ROWS, q).map((c) => c.word);
const folds = (q, want) => eq(cj(q).includes(want), true, `${q} folds to ${want} — got [${cj(q)}]`);

folds("食べます", "食べる");
folds("たべます", "食べる");
folds("tabemasu", "食べる");
folds("飲みます", "飲む");
folds("のみます", "飲む");
folds("待ちます", "待つ");
folds("話します", "話す");
folds("買います", "買う");
folds("勉強します", "勉強する");
folds("きます", "来る");
folds("飲みませんでした", "飲む");
folds("飲みましょう", "飲む");

folds("食べて", "食べる");
folds("飲んで", "飲む");
folds("nonde", "飲む");
folds("書いて", "書く");
folds("話して", "話す");
folds("待って", "待つ");
folds("勉強して", "勉強する");
folds("飲んだ", "飲む");
folds("食べた", "食べる");

folds("飲まない", "飲む");
folds("食べない", "食べる");
folds("買わない", "買う");
folds("こない", "来る");
folds("高くて", "高い");
folds("高かった", "高い");
folds("高くない", "高い");

// 行く is the one verb whose て-form ignores its ending, so って must reach く too.
folds("行って", "行く");
folds("いって", "行く");
// ...but only from that stem. A blanket って → く would answer 買って with 書く.
eq(cj("買って").includes("書く"), false, "って does not fold to く off any other stem");
folds("買って", "買う");
// 行って really is both verbs written down — showing both is the honest answer.
eq(cj("行って").includes("行う"), true, "行って is genuinely ambiguous, and says so");
// The dictionary is the filter: 食べむ and 行つ get generated and then find nothing.
eq(cj("食べます").includes("飲む"), false, "an over-generous guess dies on lookup");
// です carries the politeness for the classes that cannot conjugate for it.
folds("高いです", "高い");
folds("静かです", "静か");
folds("静かでした", "静か");
folds("図書館です", "図書館");

/* Potential, passive and causative — MODS builds each of them into a fresh
   ichidan verb, so the fold has to run back down through one. */
folds("飲める", "飲む");
folds("行ける", "行く");
folds("話せる", "話す");
folds("待てる", "待つ");
folds("買える", "買う");
folds("nomeru", "飲む");
folds("飲まれる", "飲む");
folds("買われる", "買う");
folds("飲ませる", "飲む");
folds("買わせる", "買う");
folds("食べられる", "食べる");
folds("食べさせる", "食べる");
folds("tabesaseru", "食べる");
// ら-nuki: not textbook, but it is what gets said and what gets typed.
folds("食べれる", "食べる");
// する has no regular potential — できる replaces it wholesale.
folds("勉強できる", "勉強する");
folds("勉強される", "勉強する");
folds("勉強させる", "勉強する");
folds("来られる", "来る");
folds("こられる", "来る");
folds("来させる", "来る");

/* Derived verbs stack, so one peel is not enough: these unwind two and three deep. */
folds("行けます", "行く");
folds("飲まれました", "飲む");
folds("食べさせない", "食べる");
folds("食べさせられる", "食べる");
eq(cj("食べさせられます")[0], "食べる", `three peels deep still lands first — got [${cj("食べさせられます")}]`);
// The potential peel takes any る, so every ichidan verb runs through it. It must
// not cost 食べる its own entry.
eq(cj("食べる")[0], "食べる", "a dictionary form still answers as itself");

// A form still loses to a word actually spelled that way.
eq(cj("いく")[0], "行く", "an exact hit still outranks a deconjugated one");

// The committed artifact, not just the ranking over it: a bad part-of-speech map
// in build-dict.mjs would silently mistype every entry, and nothing else would notice.
const dict = JSON.parse(readFileSync(new URL("../src/dict.json", import.meta.url), "utf8"));
const find = (w) => dict.find((r) => r[0] === w);
eq(dict.length > 20000, true, "the dictionary is the common subset, not a stub");
eq(find("行く")[3], "godan", "行く is godan — the v5k-s irregularity detectType cannot see");
eq(find("食べる")[3], "ichidan", "食べる is ichidan");
eq(find("来る")[3], "kuru", "来る is kuru");
eq(find("高い")[3], "i-adj", "高い is an い-adjective");
eq(find("静か")[3], "na-adj", "静か is a な-adjective");
eq(find("図書館")[3], "noun", "図書館 is a noun");
// 帰る/変える is the pair the reading heuristic gets wrong; JMdict has it as data.
eq(find("帰る")[3], "godan", "帰る is godan");
eq(find("変える")[3], "ichidan", "変える is ichidan");
// JMdict lists 勉強 as a noun tagged `vs`; build-dict emits the する form too.
eq(find("勉強する")[3], "suru", "the する form is emitted for vs-tagged nouns");
eq(find("勉強")[3], "noun", "and the bare noun is kept alongside it");
eq(dict.every((r) => TYPES.some((t) => t.id === r[3])), true, "every entry carries a class the engine knows");
eq(dict.every((r) => r[1] && !/[a-zA-Z]/.test(r[1])), true, "every reading is kana, never romaji");
// Every surface form is indexed, not just the head: a learner types whichever
// spelling they read, and indexing one of three meant two of them found nothing.
eq(find("解る")[3], "godan", "an alternate kanji form is its own row");
eq(find("判る")[3], "godan", "and so is the third spelling of the same word");
// 拘る has no kanji form JMdict marks common, which used to head the entry with its
// reading and leave the kanji unfindable.
eq(find("拘る")[3], "godan", "an entry with no common kanji still heads with kanji");

// The rare tier — everything outside the common subset, loaded only when the
// common one misses. Split by build-dict, so nothing else notices if it goes empty.
const rare = JSON.parse(readFileSync(new URL("../src/dict-rare.json", import.meta.url), "utf8"));
eq(rare.length > 100000, true, "the rare tier is the rest of JMdict, not a stub");
eq(rare.every((r) => TYPES.some((t) => t.id === r[3])), true, "rare entries carry a class too");
// Homographs put the odd spelling in both tiers — 大分 is two JMdict entries — but
// the tier that matters is the one holding what the common subset never had.
eq(dict.some((r) => r[0] === "黄昏れる"), false, "a rare word is absent from the common tier");
eq(rare.some((r) => r[0] === "黄昏れる"), true, "and present in the rare one");
eq(rankMatches(rare, "黄昏れる", false)[0].common, false, "a rare hit is not flagged common");

/* ---------------- lookup against the real dictionary ---------------- */
group("lookup: loanwords");
const look = (q) => rankMatches(dict, q);
const words = (q) => look(q).map((c) => c.word);
const finds = (q, want) => eq(look(q).some((c) => c.sure && c.word === want), true, `${q} finds ${want} — got [${words(q)}]`);

// JMdict reads テレビ as テレビ, so a query folded to hiragana never equalled it.
for (const q of ["terebi", "TEREBI", "てれび", "テレビ", "ﾃﾚﾋﾞ"]) finds(q, "テレビ");
for (const q of ["ko-hi-", "koohii", "kouhii", "こーひー", "こおひい", "コーヒー"]) finds(q, "コーヒー");
for (const q of ["paatii", "pa-ti-"]) finds(q, "パーティー");
finds("tsuzuku", "続く"); // the romaji the app itself prints for つづく
finds("Tシャツ", "Ｔシャツ");
// The dictionary heads these with kanji nobody writes: 珈琲, 硝子.
finds("garasu", "ガラス");
eq(words("珈琲")[0], "珈琲", "though the kanji is still there for whoever types it");
eq(words("ねこ").filter((w) => ["猫", "ネコ"].includes(w)).join(), "猫", "a native word with a katakana reading keeps its kanji, once");
finds("vaiorin", "ヴァイオリン");
finds("di-zeru", "ディーゼル");
finds("baiorin", "バイオリン");
// The long mark is what a learner drops first: "ramen", not "raamen".
finds("ramen", "ラーメン");
finds("takushi", "タクシー");
finds("kohi", "コーヒー");
// ...which must not put a longer word ahead of the one actually typed.
eq(words("biru")[0], "ビル", "biru is a building before it is a beer");
eq(words("biru").includes("ビール"), true, "and the beer is still offered");
const loans = dict.filter((r) => /^[ァ-ヶー]+$/.test(r[1]));
const lost = loans.filter((_, i) => i % 9 === 0).flatMap((r) =>
  [romaji(r[1]), r[1].replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))]
    .filter((q) => !rankMatches(loans, q).some((c) => c.sure && c.reading === r[1])).map((q) => q + " → " + r[1]));
eq(lost.join(", "), "", "every sampled loanword answers to its romaji and its hiragana");

group("lookup: words that share a reading");
// Only three were ever shown, in the dictionary's order: きょう gave 京, 卿 and 境.
for (const [q, want] of [["きょう", "今日"], ["よる", "夜"], ["き", "木"], ["しめる", "閉める"], ["あつい", "暑い"], ["かみ", "紙"],
  ["きる", "切る"], ["くる", "来る"], ["はは", "母"], ["いま", "今"], ["でんき", "電気"], ["せんせい", "先生"], ["たつ", "立つ"]])
  eq(words(q)[0], want, `${q} offers ${want} first — got [${words(q).slice(0, 4)}]`);
for (const [q, all] of [["かみ", ["紙", "髪", "神"]], ["きる", ["切る", "着る", "斬る"]], ["かえる", ["帰る", "変える", "返る", "替える"]],
  ["あつい", ["暑い", "熱い", "厚い"]], ["はし", ["橋", "箸", "端"]], ["は", ["歯", "葉", "羽"]]])
  eq(all.filter((w) => !words(q).includes(w)).join(), "", `${q} offers every word read that way — got [${words(q)}]`);
// 会う, 逢う and 遭う are one JMdict entry in three spellings: one answer, not three.
eq(words("わかる").filter((w) => ["分かる", "解る", "判る"].includes(w)).join(), "分かる", "spellings of one entry are one candidate");
eq(words("解る")[0], "解る", "but the spelling a learner typed is the one they get");
eq(words("明日").length > 0 && look("明日").some((c) => c.reading === "あした"), true, "明日 still offers あした");

group("lookup: words written in kana");
const kana1 = (q, word, type) => { const c = look(q)[0]; eq([c?.word, c?.reading, c?.type].join(), [word, word, type].join(), `${q} is written ${word}`); };
kana1("する", "する", "suru");
kana1("suru", "する", "suru");
kana1("これ", "これ", "noun");
kana1("いる", "いる", "ichidan");
kana1("ある", "ある", "godan");
kana1("いい", "いい", "i-adj");
kana1("きれい", "きれい", "na-adj");
kana1("しました", "する", "suru");
eq(look("為る")[0].word, "為る", "asked for in kanji, it answers in kanji");
// The two lists are typed by hand, so each entry has to name a real dictionary row.
const isRow = new Set(dict.map((r) => r[0] + "|" + r[1]));
eq([...FIRST.keys()].filter((k) => !isRow.has(k)).join(", "), "", "every word ranked first is in the dictionary");
eq([...IN_KANA].filter((k) => !isRow.has(k)).join(", "), "", "every word written in kana is in the dictionary");

group("lookup: conjugated forms");
for (const [q, want] of [
  ["食べている", "食べる"], ["たべています", "食べる"], ["食べていました", "食べる"], ["食べてる", "食べる"], ["食べてた", "食べる"],
  ["飲んでいる", "飲む"], ["勉強している", "勉強する"], ["行こう", "行く"], ["たべよう", "食べる"], ["勉強しよう", "勉強する"],
  ["来よう", "来る"], ["こよう", "来る"], ["食べなければ", "食べる"], ["行かなきゃ", "行く"], ["飲まなくちゃ", "飲む"], ["飲めば", "飲む"],
  ["高ければ", "高い"], ["食べたい", "食べる"], ["食べたくなかった", "食べる"], ["飲みたかった", "飲む"], ["飲め", "飲む"], ["食べろ", "食べる"],
  ["勉強しろ", "勉強する"], ["来い", "来る"], ["食べたら", "食べる"], ["飲んだら", "飲む"], ["食べたり", "食べる"], ["食べそう", "食べる"],
  ["高そう", "高い"], ["食べてください", "食べる"], ["食べてしまった", "食べる"], ["食べちゃった", "食べる"], ["食べなさい", "食べる"],
  ["食べながら", "食べる"], ["食べすぎた", "食べる"], ["食べないで", "食べる"], ["食べずに", "食べる"], ["食べられていました", "食べる"],
  ["行きたいです", "行く"], ["静かだった", "静か"], ["静かじゃない", "静か"], ["静かだろう", "静か"], ["高いでしょう", "高い"],
]) folds(q, want);
finds("おっしゃいます", "おっしゃる");
finds("くださいます", "くださる");
finds("かっこよくない", "格好いい");
finds("愛さない", "愛する");
finds("うるさそう", "うるさい"); // not うる + さそう
finds("少なかった", "少ない");   // not 少 + くなかった
finds("よさそう", "いい");
finds("ＯＫした", "ＯＫする");
finds("ことがない", "事がある");
/* With every match on show, a guess of the wrong class is no longer cut off by the
   three-row limit: いって cannot come from いつ, a noun, nor from いる, which gives いて. */
const never = (q, bad) => eq(bad.filter((w) => words(q).includes(w)).join(), "", `${q} does not offer ${bad} — got [${words(q)}]`);
never("いって", ["いつ", "五", "いる", "いい", "幾"]);
never("さけ", ["作", "策", "歳", "才", "差異"]);
never("みて", ["三つ", "蜜"]);
never("そう", ["酢", "巣", "素"]);
never("ある", ["ヴァルヴ"]);
eq(words("いって").filter((w) => w === "行く").length, 1, "行く is offered once, not again as ゆく");
eq(["行く", "言う"].every((w) => words("いって").slice(0, 3).includes(w)), true, `いって leads with the likely verbs — got [${words("いって")}]`);
eq(words("かいます").includes("刈る"), false, "買います is not 刈る: only the honorifics turn り into い");
// Whatever the app can show, it can look up: every form of every class, both spellings.
const irregulars = ["行く", "来る", "持ってくる", "為る", "問う", "いらっしゃる", "下さる", "格好いい", "愛する", "呉れる", "良い"];
const probes = [
  ...dict.filter((r) => irregulars.includes(r[0])),
  ...TYPES.flatMap(({ id }) => dict.filter((r) => r[3] === id && r[0] !== "無い").filter((_, i, a) => i % Math.ceil(a.length / 60) === 0)),
];
const unfound = probes.flatMap((r) => conjugate(W(r[0], r[1], r[3]))
  .flatMap((f) => [formText(f), formKana(f)])
  .filter((q) => !rankMatches([r], q).some((c) => c.sure)).map((q) => q + " → " + r[0]));
eq([...new Set(unfound)].slice(0, 20).join(", "), "", `every form the app shows can be looked up (${unfound.length} cannot)`);

group("lookup: downloads");
/* The loader is the part a learner on a train meets. fetch is stubbed because the
   failure is the network's; everything after it is the real lookup. */
const realFetch = globalThis.fetch;
const asked = [];
let down = true;
globalThis.fetch = async (url) => {
  asked.push(String(url).split("/").pop());
  if (down) throw new TypeError("Failed to fetch");
  return new Response(JSON.stringify(String(url).includes("rare") ? [["黄昏れる", "たそがれる", "to fade into dusk", "ichidan", "intrans"]] : dict));
};
const failure = await lookupWord("terebi").then(() => "", (e) => e.message);
eq(/dictionary/i.test(failure) && /connection/i.test(failure), true, `a failed download says what to do — got "${failure}"`);
down = false;
eq((await lookupWord("terebi").catch(() => []))[0]?.word, "テレビ", "the next lookup tries again");
eq(asked.some((u) => u.includes("rare")), false, "a loanword is answered without the 22 MB half");
await lookupWord("いく");
eq(asked.length, 2, "and once it has arrived it is not fetched again");
eq((await lookupWord("黄昏れる").catch(() => []))[0]?.word, "黄昏れる", "a rare word still comes from the rare half");
globalThis.fetch = realFetch;

group("example sentences: the request");
/* Only the network is stubbed. The replies are the shapes the Messages API documents:
   current models think first, so the text is not the first block, and a reply can stop
   for a reason other than being finished. */
{
  const realStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => "test-key" } });
  const sentence = { ja: "本を読みます。", kana: "ほんをよみます。", en: "I read a book." };
  const good = JSON.stringify({ examples: [sentence] });
  const reply = (text, stop_reason = "end_turn") => [200, { stop_reason, content: [{ type: "thinking", thinking: "", signature: "s" }, ...(text === null ? [] : [{ type: "text", text }])] }];
  let sent;
  const askWith = async ([status, body]) => {
    globalThis.fetch = async (_url, init) => { sent = JSON.parse(init.body); return new Response(JSON.stringify(body), { status }); };
    return fetchExamples({ word: "読む", reading: "よむ", meaning: "to read" }).then((got) => ({ got }), (e) => ({ error: e.message }));
  };

  eq((await askWith(reply(good))).got?.[0]?.ja, sentence.ja, "the sentences are read past the thinking block");
  eq(sent.model, "claude-sonnet-5-6", "asks a current model");
  /* Thinking is always on here and counts towards max_tokens: the old limit of 1000
     could be used up before the first sentence. */
  eq(sent.max_tokens >= 8000, true, `leaves room for thinking as well as the answer — got ${sent.max_tokens}`);
  eq(sent.output_config?.effort, "low", "and asks for little of it, as this is three short sentences");
  eq(["temperature", "top_p", "top_k", "thinking"].filter((k) => k in sent).join(", "), "", "sends nothing the model rejects");

  const says = async (r, pattern, label) => { const { error = "" } = await askWith(r); eq(pattern.test(error), true, `${label} — got "${error}"`); };
  await says(reply(null, "refusal"), /declined/i, "a refusal says so");
  await says(reply('{"examples":[{"ja":"本', "max_tokens"), /cut off.*try again/i, "a reply that ran out of room says so");
  await says(reply("Here are three sentences."), /couldn't be read.*try again/i, "a reply that is not JSON says so");
  await says([404, { type: "error" }], /model.*update/i, "a retired model is not blamed on the key");
  await says([401, { type: "error" }], /key/i, "a bad key still is");

  globalThis.fetch = realFetch;
  if (realStorage) Object.defineProperty(globalThis, "localStorage", realStorage); else delete globalThis.localStorage;
}

/* ---------------- meaning questions ---------------- */
group("meaning questions");
const V = (id, meaning) => ({ id, word: id, reading: id, meaning, type: "noun" });
const deck = [V("a", "library"), V("b", "station"), V("c", "school"), V("d", "")];

const mi = meaningItems(deck, deck);
eq(mi.length, 6, "a gloss pair per glossed word, and none for the ungloss'd one");
eq(mi.filter((i) => i.kind === "mean-en").length, 3, "half ask word → gloss");
eq(mi.filter((i) => i.kind === "mean-ja").length, 3, "half ask gloss → word");
eq(mi.every((i) => !i.opts.includes(i.wordId)), true, "a word is never its own distractor");
eq(mi.every((i) => !i.opts.includes("d")), true, "an ungloss'd word cannot be a distractor either");

// Drilling one word still needs distractors, so they come from the whole deck.
eq(meaningItems([deck[0]], deck).length, 2, "a one-word selection still gets its pair");
const pair = deck.slice(0, 2);
eq(meaningItems(pair, pair).length, 0, "a two-word deck cannot fill a choice, so it asks nothing");

// Two words that mean the same thing would make a question with two right answers.
const dup = [V("a", "library"), V("b", "library"), V("c", "school"), V("d", "station")];
eq(meaningItems([dup[0]], dup).every((i) => !i.opts.includes("b")), true,
   "a same-gloss word is never offered as a wrong answer");

/* ---------------- flash cards ---------------- */
group("flash cards");
const FC = (id, word, reading, type) => ({ id, word, reading, type, meaning: "x" });
const eat = FC("eat", "食べる", "たべる", "ichidan");
const book = FC("book", "本", "ほん", "noun");

const ci = cardItems([eat], ["dict", "masu", "te"]);
eq(ci.length, 3, "one card per selected form");
eq(ci.every((i) => i.kind === "card"), true, "every item is a card");
eq(ci.every((i) => i.wordId === "eat" && i.formId && i.fromId === null), true, "a card carries a real form id");
eq(ci.map((i) => i.formId).join(","), "dict,masu,te", "cards come out in engine form order");
eq(cardItems([eat], ["nope"]).length, 0, "a form id the word does not have yields nothing");
eq(cardItems([], ["dict"]).length, 0, "an empty pool yields nothing");

// 食べられる is both the potential and the passive. Two cards with one front and
// contradicting backs is a trap rather than a drill, so the first of the pair in
// engine order wins and the second is dropped.
const both = cardItems([eat], ["pot", "pass"]);
eq(both.length, 1, "a homograph pair collapses to one card");
eq(both[0].formId, "pot", "and it is the first of the pair in engine order");

// A noun is not a special case: build() routes it through buildNaAdj, which gives
// it ten forms of its own. This is why flash cards need no Meaning question.
eq(cardItems([book], ["dict", "desu", "janai"]).length, 3, "a noun yields cards like anything else");
eq(cardItems([eat, book], ["dict"]).length, 2, "one card per word per form across the pool");

/* ---------------- te rules ---------------- */
// The whole point of the stats feature is aggregating along the grammar, so a
// misfiled rule silently merges two different lessons into one number.
group("te rules");
const rule = (w) => (teRule(w) || {}).id;
eq(rule(W("買う", "かう", "godan")), "godan.te.sokuon", "う takes っ");
eq(rule(W("待つ", "まつ", "godan")), "godan.te.sokuon", "つ takes っ");
eq(rule(W("帰る", "かえる", "godan")), "godan.te.sokuon", "godan る takes っ");
eq(rule(W("書く", "かく", "godan")), "godan.te.ionbin", "く takes い");
eq(rule(W("泳ぐ", "およぐ", "godan")), "godan.te.ionbin", "ぐ is イ音便 too, voiced — same rule as く");
eq(rule(W("話す", "はなす", "godan")), "godan.te.su", "す is the plain い-stem, not an 音便");
eq(rule(W("死ぬ", "しぬ", "godan")), "godan.te.hatsuon", "ぬ goes nasal");
eq(rule(W("遊ぶ", "あそぶ", "godan")), "godan.te.hatsuon", "ぶ goes nasal");
eq(rule(W("飲む", "のむ", "godan")), "godan.te.hatsuon", "む goes nasal");
eq(rule(W("行く", "いく", "godan")), "godan.te.iku", "行く is its own rule, not the く rule");
eq(rule(W("行く", "ゆく", "godan")), "godan.te.iku", "and read ゆく it is still that rule");
eq(rule(W("問う", "とう", "godan")), "godan.te.uonbin", "問う is not a って verb, so it must not score as one");
eq(teRule(W("食べる", "たべる", "ichidan")), null, "ichidan has no euphonic rule");
eq(teRule(W("勉強する", "べんきょうする", "suru")), null, "suru has no euphonic rule");
eq(teRule(W("高い", "たかい", "i-adj")), null, "i-adj has no euphonic rule");
eq(teRule(W("飲む", "のむ", "godan")).jp, "撥音便", "the label names the 音便 for display");

/* ---------------- quiz stats ---------------- */
group("quiz stats");
const nomu = W("飲む", "のむ", "godan");
const asobu = W("遊ぶ", "あそぶ", "godan");
const taberu = W("食べる", "たべる", "ichidan");

// keyed on the natural pair, because Import mints fresh ids
eq(wordKey(nomu), "飲む|のむ", "key is word|reading");

// recording is pure and accumulates
let s = record(EMPTY, nomu, "te", true, 1000);
s = record(s, nomu, "te", false, 2000);
eq(statFor(s, nomu, "te").n, 2, "two attempts recorded");
eq(statFor(s, nomu, "te").ok, 1, "one correct");
eq(statFor(s, nomu, "te").last, 2000, "last is the newest timestamp");
eq(statFor(s, nomu, "te").streak, -1, "a miss resets the streak negative");
eq(statFor(record(s, nomu, "te", false, 3000), nomu, "te").streak, -2, "consecutive misses deepen the streak");
eq(statFor(record(record(s, nomu, "te", true, 3000), nomu, "te", true, 4000), nomu, "te").streak, 2, "consecutive hits climb");
eq(EMPTY.entries["飲む|のむ"], undefined, "record does not mutate its input");
eq(statFor(EMPTY, nomu, "te"), null, "unseen pairs report null, not a zeroed row");

// rules aggregate across different words sharing one grammar rule
eq(ruleKey(nomu, "te").id, "godan.te.hatsuon", "godan te-form uses the euphonic rule");
eq(ruleKey(nomu, "teiru").id, "godan.te.hatsuon", "ている consumes the same て, so same rule");
eq(ruleKey(nomu, "ta").id, "godan.te.hatsuon", "た comes from the same euphonic change");
eq(ruleKey(nomu, "nakatta").id, "godan.nakatta", "なかった builds off the A-stem, no 音便");
eq(ruleKey(nomu, "masu").id, "godan.masu", "non-te forms fall through to type.form");
eq(ruleKey(taberu, "te").id, "ichidan.te", "ichidan te-form has no euphonic rule");
eq(ruleKey(nomu, MEANING).id, "meaning", "meaning questions get their own bucket");
eq(ruleKey(nomu, "masu").label.length > 0, true, "the fallback still carries a display label");

let r = record(EMPTY, nomu, "te", false, 1000);
r = record(r, asobu, "te", false, 1000);
r = record(r, asobu, "te", true, 2000);
const rules = byRule(r, [nomu, asobu]);
eq(rules.length, 1, "飲む and 遊ぶ collapse into one 撥音便 bucket");
eq(rules[0].id, "godan.te.hatsuon", "and it is the nasal rule");
eq(rules[0].n, 3, "three attempts across both words");
eq(rules[0].ok, 1, "one of them correct");
eq(rules[0].pct, 33, "percentage rounds");
eq(byRule(r, [nomu, asobu], 4).length, 0, "minN suppresses thin buckets");
eq(byRule(r, []).length, 0, "words no longer in the deck are skipped, not crashed on");
eq(byRule(r, [nomu, nomu])[0].n, byRule(r, [nomu])[0].n, "a duplicate deck entry is deduped, not double-counted");

// per-word and overall
eq(wordAccuracy(r, asobu).n, 2, "word accuracy sums that word's forms");
eq(wordAccuracy(r, taberu).n, 0, "an undrilled word reports zero, not null");
eq(totals(r).n, 3, "totals count every attempt");

// merge on import
const a = record(EMPTY, nomu, "te", true, 1000);
const b = record(EMPTY, nomu, "te", false, 5000);
const m = mergeStats(a, b);
eq(statFor(m, nomu, "te").n, 1, "merge takes the max of attempts, not the sum");
eq(statFor(m, nomu, "te").ok, 1, "merge takes the max of correct, not the sum");
eq(statFor(m, nomu, "te").last, 5000, "merge takes the newer timestamp");
eq(statFor(m, nomu, "te").streak, 0, "two streaks cannot be combined, so merge resets");
eq(statFor(mergeStats(EMPTY, b), nomu, "te").n, 1, "merging into empty keeps the incoming row");
eq(statFor(mergeStats(a, a), nomu, "te").n, 1, "merging stats with itself is idempotent");
eq(statFor(mergeStats(a, a), nomu, "te").ok, 1, "merging stats with itself is idempotent (correct)");
eq(statFor(mergeStats(EMPTY, a), nomu, "te").n, 1, "merging into EMPTY restores the incoming counts intact");
eq(statFor(mergeStats(EMPTY, a), nomu, "te").ok, 1, "merging into EMPTY restores the incoming counts intact (correct)");

// mergeStored defends untrusted boot and import data
eq(Object.keys(mergeStored(null).entries).length, 0, "null returns empty-shaped output");
eq(Object.keys(mergeStored({}).entries).length, 0, "missing entries key returns empty entries");
eq(Object.keys(mergeStored({ entries: "not an object" }).entries).length, 0, "non-object entries returns empty");

const stored = {
  entries: {
    "飲む|のむ": {
      te: { n: 3, ok: 2, last: 5000, streak: 1 },
      ta: { n: "not a number", ok: 1, last: 1000 },
      masu: { n: 2, ok: 2 },
      kanou: { n: 2, ok: 3 },
    },
    "not an object": "invalid",
  },
};
const cleaned = mergeStored(stored);
eq(statFor(cleaned, nomu, "te").n, 3, "valid entry survives sanitization");
eq(statFor(cleaned, nomu, "ta"), null, "entry with non-number n is dropped");
eq(statFor(cleaned, nomu, "masu").last, 0, "missing last coerces to zero");
eq(statFor(cleaned, nomu, "masu").streak, 0, "missing streak coerces to zero");
eq(statFor(cleaned, nomu, "kanou").ok, 2, "ok is clamped to n rather than exceeding it");

const pristine = { version: 1, entries: { "飲む|のむ": { te: { n: 5, ok: 3, last: 9999, streak: 2 } } } };
const roundtrip = mergeStored(JSON.parse(JSON.stringify(pristine)));
eq(statFor(roundtrip, nomu, "te").n, 5, "well-formed data round-trips intact");

/* ---------------- the stored deck ---------------- */
group("stored deck");
const eg = { ja: "本を読む。", kana: "ほんをよむ。", en: "I read a book." };
const full = { id: "w1", word: "飲む", reading: "のむ", meaning: "to drink", type: "godan", jlpt: "N5", trans: "trans", common: true, addedAt: 5, examples: [eg] };
eq(JSON.stringify(cleanWord(full)), JSON.stringify(full), "a good entry comes through untouched");
// One null in here blanked the whole app, and it stayed blank after a reload.
eq(JSON.stringify(cleanWord({ ...full, examples: [null, eg, "x", { ja: 4 }, { ja: "だけ" }] }).examples), JSON.stringify([eg]), "only whole example sentences survive");
eq("examples" in cleanWord({ ...full, examples: [null] }), false, "none left means no examples, not an empty box");
eq("examples" in cleanWord({ ...full, examples: "nope" }), false, "examples must be a list");
eq([null, 7, "本", {}, { word: 5 }, { word: "  " }].every((x) => cleanWord(x) === null), true, "an entry with no word is unusable");
eq(cleanWord({ word: "本", reading: 5, meaning: null, type: "noun" }).reading, "本", "a bad reading falls back to the word");
eq(cleanWord({ word: "本", type: "noun", meaning: null }).meaning, "", "a null meaning is no meaning");
eq("jlpt" in cleanWord({ ...full, jlpt: "N9" }), false, "an invalid tag would hide the word, so it goes");
eq(cleanWord({ word: "本", type: "zzz" }).type, "noun", "an unknown class is detected instead");
// Decks saved before the detection fix hold these as 来る and する verbs.
eq(cleanWord({ word: "作る", reading: "つくる", type: "kuru" }).type, "godan", "作る filed as 来る is refiled");
eq(cleanWord({ word: "刷る", reading: "する", type: "suru" }).type, "godan", "刷る filed as する is refiled");
eq(cleanWord({ word: "持ってくる", reading: "もってくる", type: "kuru" }).type, "kuru", "a real 来る verb is left alone");
eq(cleanWord({ word: "きれい", reading: "きれい", type: "noun" }).type, "noun", "any other class was the learner's choice");

const shelf = (init) => {
  const m = new Map(Object.entries(init));
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, v); }, removeItem: (k) => { m.delete(k); } };
};
const DECK = "kotoba-deck-v1", KEPT = "kotoba-deck-damaged-v1";
const two = [full, { ...full, id: "w2", word: "食べる", reading: "たべる", type: "ichidan" }];
const wordsOf = (r) => r.words && r.words.map((w) => w.word).join();

let box = shelf({});
eq(readDeck(box).words, null, "nothing stored is a first run");
box = shelf({ [DECK]: "[]" });
eq(wordsOf(readDeck(box)), "", "an emptied deck stays empty");
eq(readDeck(box).damaged, null, "and is not damage");
box = shelf({ [DECK]: JSON.stringify(two) });
eq(wordsOf(readDeck(box)), "飲む,食べる", "a good deck loads");
eq(box.m.has(KEPT), false, "with no copy kept");
const cut = JSON.stringify(two).slice(0, -20);
box = shelf({ [DECK]: cut });
eq(wordsOf(readDeck(box)), "飲む", "a cut-off deck gives back its whole entries");
eq(box.m.get(KEPT), cut, "and the original is kept");
eq(readDeck(box).damaged, cut, "and handed back so it can be offered to the learner");
eq(box.m.get(KEPT), cut, "reading it twice does not keep it twice");
box.m.set(DECK, JSON.stringify(two));
eq(readDeck(box).damaged, cut, "a later launch still offers the copy until it is dismissed");
box = shelf({ [DECK]: "{not json" });
eq(wordsOf(readDeck(box)), "", "an unreadable deck is empty, never the starter words");
box = shelf({ [DECK]: JSON.stringify([full, null, { word: 3 }]) });
eq(wordsOf(readDeck(box)), "飲む", "unusable entries are dropped");
eq(box.m.has(KEPT), true, "but not without keeping the original");
box = shelf({ [DECK]: cut });
box.setItem = () => { throw new Error("quota"); };
eq(readDeck(box).canSave, false, "if the copy cannot be kept, the original must not be overwritten");
eq(readDeck({ getItem: () => { throw new Error("denied"); } }).canSave, false, "blocked storage does not crash the launch");
eq(salvage('[{"word":"a}","n":{"x":1}},{"word":"b\\"{"},{"wo').length, 2, "braces and quotes inside a string do not end an entry");

/* ---------------- module wiring ---------------- */
// GODAN was left out of App.jsx's import list when the single file was split, so
// tapping a godan stem unmounted the whole tree. Nothing that only calls the
// engine can see that, hence this static check on the import lists themselves.
group("module wiring");
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const decomment = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const names = (src, re) => (src.match(re)?.[1] ?? "").split(",").map((s) => s.trim()).filter(Boolean);

/* Every component file, not just App.jsx: the same omission in Quiz.jsx or
   VocabView.jsx is the same blank screen, and there are eight of them now. */
const VIEWS = readdirSync(new URL("../src/", import.meta.url)).filter((f) => f.endsWith(".jsx"));
const SOURCES = ["engine.js", "settings.js", "stats.js", "deck.js", "everyday.js", "theme.js", "ui.jsx"];

eq(VIEWS.length > 1, true, "found the component files");
for (const view of VIEWS) {
  const src = read("../src/" + view);
  /* Strings and JSX text are not references: a Section labelled "Word classes"
     is not a call to Word, and settings.show.romaji is not a call to romaji. */
  const code = decomment(src).replace(/"[^"]*"|'[^']*'/g, '""').replace(/>[^<>{}]*</g, "><");
  /* A name the file defines itself, or already imports from somewhere else,
     needs no import from here — GROUPS is exported by both engine and charts. */
  const local = new RegExp("(?:function|const|let)\\s+(\\w+)", "g");
  const own = new Set([...code.matchAll(local)].map((m) => m[1]));
  for (const m of src.matchAll(/import\s+\{([^}]*)\}\s+from\s+"\.\/([\w.]+)"/g))
    for (const n of m[1].split(",")) own.add(n.trim().split(/\s+as\s+/).pop() + "@" + m[2]);
  for (const file of SOURCES) {
    if (view === file) continue;
    const dep = decomment(read("../src/" + file));
    const exported = names(dep, /export \{([^{}]*?)\}/)
      .concat([...dep.matchAll(/export (?:const|function) (\w+)/g)].map((m) => m[1]));
    const imported = names(src, new RegExp('import \\{([^{}]*?)\\} from "\\./' + file.replace(".", "\\.") + '"'));
    eq(exported.length > 0, true, `found the export list of ${file}`);
    for (const name of exported)
      // \b treats "-" as a boundary, so a CSS class like .kd-seg reads as a
      // reference to the export `seg`. Exclude hyphens on both sides.
      if (!own.has(name) && ![...own].some((k) => k.startsWith(name + "@")) &&
          new RegExp(`(?<![\\w.-])${name}(?![\\w-])`).test(code))
        eq(imported.includes(name), true, `${view} references ${name} but does not import it from ${file}`);
  }
}

/* ---------------- release notes ---------------- */
group("release notes");
/* A device is shown the entries above the version it last ran, so notes for a
   version package.json never reached are shown to nobody. A bump with no entry is
   allowed, and ships in silence. */
{
  const { version } = JSON.parse(read("../package.json"));
  const at = CHANGELOG.findIndex((e) => e.version === version);
  eq(at <= 0, true, `the newest notes, ${CHANGELOG[0].version}, are for the version being built, ${version}`);
  eq(new Set(CHANGELOG.map((e) => e.version)).size, CHANGELOG.length, "each version has one entry");
}

/* ---------------- reference charts ---------------- */
group("reference charts");
/* Kana, the reading separator and the long mark, nothing else. A kanji left in a
   reading slot renders as garbage romaji, and a matrix row one cell short shifts
   every reading after it under the wrong column heading — the two mistakes a
   table this size hides best. */
const KANA_ONLY = /^[ぁ-んァ-ヺ・ー]+$/;
eq(new Set(CHARTS.map((c) => c.title)).size, CHARTS.length, "chart titles are unique — they are React keys");
eq(CHARTS.every((c) => GROUPS.includes(c.group)), true, "every chart names a subject the tab row will show");
/* The view filters CHARTS by subject, so a group split across two stretches of
   the array would reorder that tab's charts and strand the notes that say
   "above" and "below". */
eq(CHARTS.map((c) => c.group).filter((g, i, a) => g !== a[i - 1]).length, GROUPS.length,
   "each subject's charts sit together in CHARTS");
for (const c of CHARTS) {
  eq(!!(c.title && c.jp && c.note), true, `${c.title || "(untitled)"} has a title, a JP label and a note`);
  const keys = c.cols ? c.rows.map((r) => r.k) : c.rows.map((r) => r[0]);
  eq(new Set(keys).size, keys.length, `${c.title} · row keys are unique`);
  if (c.cols) for (const r of c.rows) eq(r.cells.length, c.cols.length, `${c.title} · row ${r.k} has one cell per column`);
  else for (const r of c.rows) {
    eq(r.length, 3, `${c.title} · row ${r[0]} is [kanji, reading, gloss]`);
    eq(r[1] !== GAP, true, `${c.title} · row ${r[0]} is a reading, not a gap — a list has no column to leave empty`);
  }
  /* A gap is the one cell with nothing to check: it is a hole in the grid, and
     the row-length assertion above is what keeps it in its own column. */
  const readings = c.cols
    ? c.rows.flatMap((r) => r.cells.filter((raw) => raw !== GAP).map((raw) => [r.k, raw]))
    : c.rows.map((r) => [r[0], r[1]]);
  for (const [label, raw] of readings) {
    const { kana } = cell(raw);
    eq(KANA_ONLY.test(kana), true, `${c.title} · ${label} · "${kana}" is kana only`);
    eq(/[ぁ-んァ-ヺ]/.test(chartRomaji(kana)), false, `${c.title} · ${label} · "${kana}" transliterates fully`);
  }
}

/* The notes are prose, so nothing above reads them, and two of them taught the
   opposite of the truth. シ and ン start their short strokes at the left, ツ and ソ
   at the top. */
{
  const strokes = CHARTS.find((c) => c.title === "Katakana").note;
  const from = (side) => strokes.match(new RegExp(`([ァ-ヶ]) and ([ァ-ヶ]) (?:take their short strokes in )?from the ${side}`))?.slice(1).join("");
  eq(from("left"), "シン", "the katakana note · short strokes from the left");
  eq(from("top"), "ツソ", "the katakana note · short strokes from the top");

  /* 北 is north and 東 is east, so a compound that reads in the same order as its
     own gloss cannot be described as the reverse of it. */
  const compass = CHARTS.find((c) => c.title === "Compass points");
  const point = Object.fromEntries(compass.rows.filter((r) => r[0].length === 1).map((r) => [r[0], r[2]]));
  const diagonals = compass.rows.filter((r) => /^(north|south)(east|west)$/.test(r[2]));
  eq(diagonals.length, 4, "the compass chart has all four diagonals");
  const sameOrder = diagonals.every(([ja, , en]) => [...ja].map((k) => point[k]).join("") === en);
  eq(sameOrder, true, "the diagonals name their points in English order");
  eq(/reverse of English/.test(compass.note), !sameOrder, "the compass note agrees with its own rows");
}

/* The godan verb tables are typed out by hand while the engine derives the same
   forms from its own kana table. A slip in one cell hides completely: the chart
   renders, the romaji under it is correct for the wrong kana, and only the card
   beside it disagrees. So check the columns against the engine, not by eye. */
const chartRows = (t) => CHARTS.find((c) => c.title === t).rows;
const godanDict = chartRows("Dictionary forms, ending by ending");
for (const [title, build] of [
  ["The て form, ending by ending", (stem, g) => stem + g.te],
  ["The ない form, ending by ending", (stem, g) => stem + g.a + "ない"],
  ["The たい form, ending by ending", (stem, g) => stem + g.i + "たい"],
]) {
  const rows = chartRows(title);
  eq(rows.length, godanDict.length, `${title} · one row per dictionary form`);
  rows.forEach((r, i) => {
    const dict = cell(godanDict[i].cells[0]).kana;
    eq(cell(r.cells[0]).kana, build(dict.slice(0, -1), GODAN[dict.slice(-1)]),
       `${title} · ${r.k} · the engine conjugates ${dict} the same way`);
  });
}

/* Each katakana grid is its hiragana twin put through a code-point shift, so
   what is worth asserting is that the shift lands: same shape, same sounds, not
   one hiragana left behind. A single stray cell would otherwise sit there
   reading correctly and teaching the wrong script. */
const byTitle = (t) => CHARTS.find((c) => c.title === t);
const HIRAGANA_ONLY = /[ぁ-ゖ]/;
const KANA_GRIDS = [
  { h: byTitle("Hiragana"), k: byTitle("Katakana"), cells: 71 },
  { h: byTitle("The small ゃゅょ"), k: byTitle("The small ャュョ"), cells: 33 },
];
for (const { h, k, cells } of KANA_GRIDS) {
  eq(k.rows.length, h.rows.length, `${h.title} · both scripts are the same shape`);
  eq(h.rows.flatMap((r) => r.cells).filter((x) => x !== GAP).length, cells,
     `${h.title} · holds every kana it claims to`);
  for (let i = 0; i < h.rows.length; i++) {
    const hr = h.rows[i], kr = k.rows[i];
    const sounds = (r) => r.cells.map((x) => (x === GAP ? GAP : chartRomaji(cell(x).kana))).join(" ");
    eq(sounds(kr), sounds(hr), `${h.title} · ${hr.k} · reads the same in both scripts`);
    eq(kr.cells.some((x) => x !== GAP && HIRAGANA_ONLY.test(x)), false,
       `${h.title} · ${hr.k} · no hiragana left in the katakana grid`);
    eq(HIRAGANA_ONLY.test(kr.k), false, `${h.title} · ${hr.k} · row label converted too`);
  }
  /* Romaji beside the options is the answer on a kana grid, so the quiz has to
     be told. The flag travels on the question, which is all it sees. */
  for (const c of [h, k]) {
    eq(chartItems(c).every((it) => it.blind), true, `${c.title} · every question says to withhold the romaji`);
  }
}
eq(chartItems(CHARTS.find((c) => c.title === "Counters")).some((it) => it.blind), false,
   "a chart of words keeps its romaji on the options");

/* A 拗音 is one syllable, and the transliterator only knows that for the pairs
   it has an entry for — anything else falls back to spelling both kana out, so
   ぢゃ would come back "jiya" rather than failing. The い surviving into the
   romaji is the tell, and no real glide has one. */
for (const { h, k } of KANA_GRIDS.slice(1)) {
  for (const c of [h, k]) {
    for (const r of c.rows) {
      for (const raw of r.cells) {
        const rom = chartRomaji(cell(raw).kana);
        eq(/i/.test(rom), false, `${c.title} · ${r.k} · "${rom}" glides rather than spelling the い out`);
      }
    }
  }
}

/* ---------------- chart quiz ---------------- */
group("chart quiz");
/* The distractors on a chart question all come from that one chart, so a chart
   that holds two readings would ship a coin toss. Three is the floor because
   two irregular-verb charts really are that small once the row labels that
   spell their own cell are dropped — the quiz shows however many it has. */
for (const c of CHARTS) {
  const items = chartItems(c);
  eq(new Set(items.map((i) => i.kana)).size >= 3, true, `${c.title} · offers at least three readings to choose between`);
  eq(items.every((i) => i.ask && i.kana), true, `${c.title} · every question has a prompt and an answer`);
  /* A prompt that contains its own answer is a question nobody can get wrong —
     the verb tables spell the rule in the row label, and two of those labels
     are the cell beside them. */
  eq(items.every((i) => !i.ask.includes(i.kana)), true, `${c.title} · no prompt spells its own answer`);
  /* The tab-wide drill pools several charts and then takes each question's
     wrong answers back out of the chart it came from, so the stamp has to
     survive the pooling. */
  eq(items.every((i) => i.chart === c.title), true, `${c.title} · every question names the chart it came from`);
}

/* A tab's drill has to be a drill on the tab. Counting is the case that catches
   a flat sample: 112 of its 134 readings are the counters grid, so an even draw
   from the pool would hand back twelve counters and no digits at all. */
for (const g of GROUPS) {
  const charts = CHARTS.filter((c) => c.group === g);
  const q = quizQueue(charts.flatMap(chartItems), 12);
  eq(q.length, 12, `${g} · a tab drill is twelve questions`);
  eq(new Set(q).size, q.length, `${g} · no question is asked twice in one run`);
  const spread = new Set(q.map((i) => i.chart));
  eq(spread.size, Math.min(charts.length, 12), `${g} · every chart in the tab gets asked`);
}
/* One chart in, the round-robin has to collapse to a plain sample, and a chart
   smaller than the run length gives what it has rather than repeating itself. */
const tiny = chartItems(CHARTS.find((c) => c.title === "Days of the week"));
eq(quizQueue(tiny, 12).length, tiny.length, "a chart shorter than the run is asked once through");

/* ---------------- brief ---------------- */
group("brief · which words are new");

/* A fixed clock, mid-afternoon, and words stamped at midday: both are far from a
   day boundary, so nothing here turns on the minute the suite happens to run. */
const NOW = new Date(2026, 7, 26, 15, 0, 0).getTime();
const midday = (daysAgo) => new Date(2026, 7, 26 - daysAgo, 12, 0, 0).getTime();
const SINCE = midday(3);
const bw = (id, addedAt) => ({ id, word: id, reading: id, meaning: "", type: "noun", addedAt });

/* The filter is `>`, so a word stamped exactly at the marker has been seen. */
eq(briefCount(newSince([bw("a", SINCE + 1)], SINCE, NOW)), 1, "one ms after the marker is new");
eq(briefCount(newSince([bw("a", SINCE)], SINCE, NOW)), 0, "exactly the marker is not new");
eq(briefCount(newSince([bw("a", SINCE - 1)], SINCE, NOW)), 0, "one ms before the marker is not new");
eq(briefCount(newSince([{ id: "a", word: "a", reading: "a", type: "noun" }], SINCE, NOW)), 0,
   "a word with no addedAt is never new");
eq(newSince([], SINCE, NOW).length, 0, "an empty deck briefs nothing");
eq(newSince([bw("a", SINCE - 1)], SINCE, NOW).length, 0, "nothing newer than the marker is no groups");

/* Two calendar days, newest first, labelled against NOW rather than counted in
   24-hour blocks from the marker. */
const twoDays = newSince([bw("old", midday(1)), bw("new", midday(0))], SINCE, NOW);
eq(twoDays.length, 2, "words either side of midnight land in two groups");
eq(twoDays[0].label, "Today", "the newest group comes first");
eq(twoDays[1].label, "Yesterday", "the day before it is Yesterday");
eq(twoDays[0].words[0].id, "new", "today's group holds today's word");

/* One day, three words: one group, newest word first inside it. */
const oneDay = newSince(
  [bw("mid", midday(0) + 1000), bw("first", midday(0)), bw("last", midday(0) + 2000)],
  SINCE, NOW);
eq(oneDay.length, 1, "three words on one day are one group");
eq(oneDay[0].words.map((w) => w.id).join(","), "last,mid,first", "newest word leads its day");

/* Older than yesterday gets a date, not a relative word — otherwise a fortnight
   of arrivals all read as the same two headings. */
const older = newSince([bw("a", midday(2))], SINCE, NOW);
eq(older.length, 1, "a word from two days ago is new if the marker is older still");
eq(older[0].label === "Today" || older[0].label === "Yesterday", false,
   "a day older than yesterday is labelled by date");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

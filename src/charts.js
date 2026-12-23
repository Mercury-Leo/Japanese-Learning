import { romaji, shuffle } from "./engine.js";

/* The data behind the Charts view: closed sets you look up rather than drill.
   Kept out of the component so the shape can be checked by the test suite —
   a matrix row one cell short, or a kanji typed into a reading slot, is a
   silent visual bug otherwise.

   A reading is written "kana", or "kanji|kana" where the kanji matters. A
   leading "*" marks a reading that breaks the pattern its own chart otherwise
   follows: those irregulars are the only reason these charts exist, so the flag
   lives in the data rather than in a footnote. Romaji is never written down —
   it is derived from the kana by the same transliterator the deck uses, so a
   chart cannot drift from a card.

   A chart with `cols` renders as a matrix; everything else renders as a list of
   [kanji, reading, gloss]. A matrix cell holding GAP is a hole in the table
   rather than a reading: the 五十音 has nine of them, and filling them in to
   keep the rows even would slide a whole row of kana under the wrong vowel.
   A chart marked `blind` is one whose romaji is the answer rather than a gloss
   on it, so its drill stops printing romaji beside the options. */

/** A hole in a matrix. Only the kana grids have any. */
export const GAP = "-";

/* 五十音 — the two charts that are not a closed set of words but the writing
   system the rest of this file is written in, which is why they come first.

   Rows are the 行 a kana belongs to, columns the vowel, so the grid itself is
   the claim: down a column the vowel holds, across a row the consonant does.
   The romaji under a cell is the whole content here rather than a pronunciation
   aid, and it is still derived — the five cells that come out shi, chi, tsu, fu
   and o instead of si, ti, tu, hu and wo are flagged, and that flag is all a
   learner has to take on faith.

   Voiced rows share the table rather than taking a second chart: が is か with
   two dots, it lands in the same column, and splitting them would print the
   same five headings twice to say so. */
const KANA_COLS = ["a", "i", "u", "e", "o"];

const KANA_ROWS = [
  { k: "あ行", gloss: "vowels", cells: ["あ", "い", "う", "え", "お"] },
  { k: "か行", gloss: "k", cells: ["か", "き", "く", "け", "こ"] },
  { k: "さ行", gloss: "s", cells: ["さ", "*し", "す", "せ", "そ"] },
  { k: "た行", gloss: "t", cells: ["た", "*ち", "*つ", "て", "と"] },
  { k: "な行", gloss: "n", cells: ["な", "に", "ぬ", "ね", "の"] },
  { k: "は行", gloss: "h", cells: ["は", "ひ", "*ふ", "へ", "ほ"] },
  { k: "ま行", gloss: "m", cells: ["ま", "み", "む", "め", "も"] },
  { k: "や行", gloss: "y", cells: ["や", GAP, "ゆ", GAP, "よ"] },
  { k: "ら行", gloss: "r", cells: ["ら", "り", "る", "れ", "ろ"] },
  { k: "わ行", gloss: "w", cells: ["わ", GAP, GAP, GAP, "*を"] },
  { k: "ん", gloss: "n", cells: ["ん", GAP, GAP, GAP, GAP] },
  { k: "が行", gloss: "g", cells: ["が", "ぎ", "ぐ", "げ", "ご"] },
  { k: "ざ行", gloss: "z", cells: ["ざ", "*じ", "ず", "ぜ", "ぞ"] },
  { k: "だ行", gloss: "d", cells: ["だ", "*ぢ", "*づ", "で", "ど"] },
  { k: "ば行", gloss: "b", cells: ["ば", "び", "ぶ", "べ", "ぼ"] },
  { k: "ぱ行", gloss: "p", cells: ["ぱ", "ぴ", "ぷ", "ぺ", "ぽ"] },
];

/** Hiragana to katakana — the inverse of the fold the romaji table does on the
 *  way in. The katakana chart is the hiragana chart put through this, so the
 *  two grids cannot drift apart by a cell: the 行 in a row label is kanji and
 *  stays where it is, and both the irregular flag and a gap pass through
 *  untouched. */
const kata = (s) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

const HIRAGANA = {
  group: "Kana", title: "Hiragana", jp: "平仮名", blind: true,
  cols: KANA_COLS, rows: KANA_ROWS,
  note: "Down a column the vowel holds, across a row the consonant does — that is the whole of the 五十音, and the reason this is a grid rather than a list of forty-six shapes. Five cells read against their own row, and the romaji under them says which: し is shi, ち chi, つ tsu, ふ fu, and を is read o, not wo — it survives only as the particle that marks an object. The voiced rows at the bottom are not new letters, just two dots on か, さ, た and は, with a small circle on は as well for ぱ; ぢ and づ sound exactly like じ and ず and are hardly ever written. The gaps are real holes rather than omissions: や and わ lost their い and え cells along with ゐ and ゑ, and う never had a わ-row partner at all. Two marks ride on top of the grid: a small ゃ, ゅ or ょ after an い-column kana makes one syllable of the two, which is the chart below, and a small っ doubles the consonant that follows it (きって).",
};

const KATAKANA = {
  group: "Kana", title: "Katakana", jp: "片仮名", blind: true,
  cols: KANA_COLS,
  rows: KANA_ROWS.map((r) => ({ ...r, k: kata(r.k), cells: r.cells.map(kata) })),
  note: "Cell for cell the same sounds as the chart above — only the shapes are new, which is what makes this one a table to drill rather than read. It is the script for loanwords (コーヒー), for onomatopoeia, for emphasis where English reaches for italics, and for plant and animal names in technical writing. The expensive confusions are the pairs a stroke apart: シ and ツ, ソ and ン, ク and ワ, コ and ユ, ス and ヌ. In the first two it is only the direction that differs — シ and ン take their short strokes in from the left, ツ and ソ from the top. ー is katakana's own mark and the one thing this grid cannot hold: it holds the vowel in front of it instead of adding a sound, so ラーメン is ramen with the a stretched. Spellings off the grid are ordinary here too, ヴ for v among them, and the ones built from a small kana are in the last chart on this page; ヲ, ヂ and ヅ are printed for completeness: you will meet them on old signage and almost nowhere else.",
};

/* 拗音. The い column is the only one that takes a small ゃゅょ, so this grid is
   that column turned on its side: eleven rows where the gojūon has eleven
   い-column kana worth gliding, three columns for the three small kana.

   Its own table rather than a wing of the grid above, because the columns are
   not the same columns — a 拗音 has no い, え or お of its own, and heading them
   a/i/u/e/o to fit would be a lie about what the small kana does. The rows that
   break the pattern are the three that were already broken up there: し, ち and
   じ read sha, cha and ja, never sya, tya or zya. */
const YOON_COLS = ["ya", "yu", "yo"];

const YOON_ROWS = [
  { k: "き", gloss: "ky", cells: ["きゃ", "きゅ", "きょ"] },
  { k: "し", gloss: "sh", cells: ["*しゃ", "*しゅ", "*しょ"] },
  { k: "ち", gloss: "ch", cells: ["*ちゃ", "*ちゅ", "*ちょ"] },
  { k: "に", gloss: "ny", cells: ["にゃ", "にゅ", "にょ"] },
  { k: "ひ", gloss: "hy", cells: ["ひゃ", "ひゅ", "ひょ"] },
  { k: "み", gloss: "my", cells: ["みゃ", "みゅ", "みょ"] },
  { k: "り", gloss: "ry", cells: ["りゃ", "りゅ", "りょ"] },
  { k: "ぎ", gloss: "gy", cells: ["ぎゃ", "ぎゅ", "ぎょ"] },
  { k: "じ", gloss: "j", cells: ["*じゃ", "*じゅ", "*じょ"] },
  { k: "び", gloss: "by", cells: ["びゃ", "びゅ", "びょ"] },
  { k: "ぴ", gloss: "py", cells: ["ぴゃ", "ぴゅ", "ぴょ"] },
];

const YOON_HIRA = {
  group: "Kana", title: "The small ゃゅょ", jp: "拗音", blind: true,
  cols: YOON_COLS, rows: YOON_ROWS,
  note: "Two kana, one beat. An い-column kana takes a small ゃ, ゅ or ょ and its own い vanishes into the glide — きゃ is kya, one syllable, where きや is kiya, two. Size is the entire difference in writing, and it is the commonest misreading a beginner makes: 東京 is とうきょう in four beats, not とうきよう in five. Only the い column does this, which is why there are eleven rows and no more. The three that break their pattern broke it already in the grid above — し, ち and じ gave shi, chi and ji there and give sha, cha and ja here, never sya, tya or zya. ぢゃ is spellable and essentially never written; じゃ does that work.",
};

const YOON_KATA = {
  group: "Kana", title: "The small ャュョ", jp: "拗音", blind: true,
  cols: YOON_COLS,
  rows: YOON_ROWS.map((r) => ({ ...r, k: kata(r.k), cells: r.cells.map(kata) })),
  note: "The same thirty-three sounds, and the script that leans on them hardest: ジャ, シュ, チョ and their neighbours carry most of what gets borrowed into Japanese — ジャズ, シャツ, チョコレート, ニュース. The long mark often comes straight after, so ショー and ジュース are one glided beat held an extra beat. Katakana then takes the idea past this grid, which hiragana never does: a small ィ, ェ, ォ or ァ after a kana that could not otherwise reach the sound gives ティ, ディ, フォ, ウェ and ファ, the spellings that let パーティー and フォーク be written at all.",
};

const DOW = {
  group: "Time", title: "Days of the week", jp: "曜日",
  rows: [
    ["日曜日", "にちようび", "Sunday"],
    ["月曜日", "げつようび", "Monday"],
    ["火曜日", "かようび", "Tuesday"],
    ["水曜日", "すいようび", "Wednesday"],
    ["木曜日", "もくようび", "Thursday"],
    ["金曜日", "きんようび", "Friday"],
    ["土曜日", "どようび", "Saturday"],
  ],
  note: "Every day ends in 曜日 (ようび). The first kanji is the element or body it is named for — 日 sun, 月 moon, then fire, water, wood, metal, earth.",
};

const DIGITS = {
  group: "Counting", title: "Counting 1–10", jp: "数字",
  rows: [
    ["一", "いち", "1"],
    ["二", "に", "2"],
    ["三", "さん", "3"],
    ["四", "よん・し", "4"],
    ["五", "ご", "5"],
    ["六", "ろく", "6"],
    ["七", "なな・しち", "7"],
    ["八", "はち", "8"],
    ["九", "きゅう・く", "9"],
    ["十", "じゅう", "10"],
  ],
  note: "4, 7 and 9 have two readings. よん・なな・きゅう are the safe default when counting aloud; し・しち・く turn up in fixed compounds — しがつ for April, しちじ for 7 o'clock.",
};

const MONTHS = {
  group: "Time", title: "Months", jp: "月",
  rows: [
    ["一月", "いちがつ", "January"],
    ["二月", "にがつ", "February"],
    ["三月", "さんがつ", "March"],
    ["四月", "*しがつ", "April"],
    ["五月", "ごがつ", "May"],
    ["六月", "ろくがつ", "June"],
    ["七月", "*しちがつ", "July"],
    ["八月", "はちがつ", "August"],
    ["九月", "*くがつ", "September"],
    ["十月", "じゅうがつ", "October"],
    ["十一月", "じゅういちがつ", "November"],
    ["十二月", "じゅうにがつ", "December"],
  ],
  note: "Number + 月 (がつ), so counting gets you nine of them. April, July and September take the other reading only — しがつ, しちがつ, くがつ, never よんがつ, なながつ or きゅうがつ.",
};

/* Two counting systems collide here: the native series (ひとつ・ふたつ…) survives
   in the first ten days plus the 14th, 20th and 24th, and Sino-Japanese
   number+にち covers the rest. Both are in daily use, which is why the whole
   month is listed rather than the first ten and a rule. */
const DATES = {
  group: "Time", title: "Days of the month", jp: "日付",
  rows: [
    ["一日", "*ついたち", "1st"],
    ["二日", "*ふつか", "2nd"],
    ["三日", "*みっか", "3rd"],
    ["四日", "*よっか", "4th"],
    ["五日", "*いつか", "5th"],
    ["六日", "*むいか", "6th"],
    ["七日", "*なのか", "7th"],
    ["八日", "*ようか", "8th"],
    ["九日", "*ここのか", "9th"],
    ["十日", "*とおか", "10th"],
    ["十一日", "じゅういちにち", "11th"],
    ["十二日", "じゅうににち", "12th"],
    ["十三日", "じゅうさんにち", "13th"],
    ["十四日", "*じゅうよっか", "14th"],
    ["十五日", "じゅうごにち", "15th"],
    ["十六日", "じゅうろくにち", "16th"],
    ["十七日", "じゅうしちにち", "17th"],
    ["十八日", "じゅうはちにち", "18th"],
    ["十九日", "じゅうくにち", "19th"],
    ["二十日", "*はつか", "20th"],
    ["二十一日", "にじゅういちにち", "21st"],
    ["二十二日", "にじゅうににち", "22nd"],
    ["二十三日", "にじゅうさんにち", "23rd"],
    ["二十四日", "*にじゅうよっか", "24th"],
    ["二十五日", "にじゅうごにち", "25th"],
    ["二十六日", "にじゅうろくにち", "26th"],
    ["二十七日", "にじゅうしちにち", "27th"],
    ["二十八日", "にじゅうはちにち", "28th"],
    ["二十九日", "にじゅうくにち", "29th"],
    ["三十日", "さんじゅうにち", "30th"],
    ["三十一日", "さんじゅういちにち", "31st"],
  ],
  note: "The 1st to the 10th, plus the 14th, 20th and 24th, use the native series — relatives of ひとつ・ふたつ in the generic counter under Counting, not of いち・に. Everything else is number + にち, taking しち for 7 and く for 9: じゅうしちにち, じゅうくにち. 一日 is ついたち as a date but いちにち as a duration.",
};

const RELTIME = {
  group: "Time", title: "This week, last year", jp: "時を表す語",
  cols: ["before last", "last", "this", "next", "after next"],
  rows: [
    { k: "日", gloss: "day", cells: ["*一昨日|おととい", "*昨日|きのう", "*今日|きょう", "*明日|あした", "*明後日|あさって"] },
    { k: "週", gloss: "week", cells: ["先々週|せんせんしゅう", "先週|せんしゅう", "今週|こんしゅう", "来週|らいしゅう", "再来週|さらいしゅう"] },
    { k: "月", gloss: "month", cells: ["先々月|せんせんげつ", "先月|せんげつ", "今月|こんげつ", "来月|らいげつ", "再来月|さらいげつ"] },
    { k: "年", gloss: "year", cells: ["*一昨年|おととし", "*去年|きょねん", "*今年|ことし", "来年|らいねん", "再来年|さらいねん"] },
  ],
  note: "週 and 月 are the pattern: 先・今・来, with 再来 for the far end. The 日 row abandons it — every one of those is a native word wearing kanji, so きょう and あした, never こんにち or めいじつ. 年 breaks three times: おととし, きょねん, ことし. Formal alternates exist for the front row — あす for あした, 昨年 (さくねん) for 去年.",
};

const HOURS = {
  group: "Time", title: "Telling the time", jp: "時刻",
  rows: [
    ["一時", "いちじ", "1:00"],
    ["二時", "にじ", "2:00"],
    ["三時", "さんじ", "3:00"],
    ["四時", "*よじ", "4:00"],
    ["五時", "ごじ", "5:00"],
    ["六時", "ろくじ", "6:00"],
    ["七時", "*しちじ", "7:00"],
    ["八時", "はちじ", "8:00"],
    ["九時", "*くじ", "9:00"],
    ["十時", "じゅうじ", "10:00"],
    ["十一時", "じゅういちじ", "11:00"],
    ["十二時", "じゅうにじ", "12:00"],
  ],
  note: "Number + 時 (じ), except 4, which is よじ and never しじ or よんじ. 7 and 9 take the compound readings: しちじ, くじ. Minutes ride the 分 counter, the noisiest row in the counter table under Counting — 四時十五分 is よじじゅうごふん. Half past is 半 (はん); 午前 and 午後 mark am and pm.",
};

/* 間 (かん) is the whole chart: it turns a point on the clock into a stretch of
   time, and every unit takes it differently — or, for 日, abandons the
   Sino-Japanese numbers altogether and borrows the date readings. */
const DURATION = {
  group: "Time", title: "How long, not when", jp: "期間",
  cols: ["1", "2", "4", "6", "8", "10"],
  rows: [
    { k: "時間", gloss: "hours", cells: ["一時間|いちじかん", "二時間|にじかん", "*四時間|よじかん", "六時間|ろくじかん", "八時間|はちじかん", "十時間|じゅうじかん"] },
    { k: "日間", gloss: "days", cells: ["*一日|いちにち", "*二日間|ふつかかん", "*四日間|よっかかん", "*六日間|むいかかん", "*八日間|ようかかん", "*十日間|とおかかん"] },
    { k: "週間", gloss: "weeks", cells: ["*一週間|いっしゅうかん", "二週間|にしゅうかん", "四週間|よんしゅうかん", "六週間|ろくしゅうかん", "*八週間|はっしゅうかん", "*十週間|じゅっしゅうかん"] },
    { k: "か月", gloss: "months", cells: ["*一か月|いっかげつ", "二か月|にかげつ", "四か月|よんかげつ", "*六か月|ろっかげつ", "八か月|はちかげつ", "*十か月|じゅっかげつ"] },
    { k: "年間", gloss: "years", cells: ["一年間|いちねんかん", "二年間|にねんかん", "*四年間|よねんかん", "六年間|ろくねんかん", "八年間|はちねんかん", "十年間|じゅうねんかん"] },
  ],
  note: "二時 is 2 o'clock, 二時間 is two hours — 間 is what makes it a span, and leaving it off changes the meaning rather than the register. Days are the odd row: they borrow the date readings from the chart above, so two days is ふつかかん and one day is simply いちにち, no 間 at all. 4 keeps よ in 時間 and 年間 — よじかん, よねんかん — and takes よん everywhere else. か月 doubles up at 1, 6 and 10; 八か月 is usually はちかげつ, though はっかげつ is heard too.",
};

const COUNTERS = {
  group: "Counting", title: "Counters", jp: "助数詞",
  /* 4 earns a column of its own: it is よん nearly everywhere, and the four
     places it is not are all in daily use. */
  cols: ["1", "2", "3", "4", "6", "8", "10", "何"],
  rows: [
    { k: "つ", gloss: "generic", cells: ["*ひとつ", "*ふたつ", "*みっつ", "*よっつ", "*むっつ", "*やっつ", "*とお", "*いくつ"] },
    { k: "人", gloss: "people", cells: ["*ひとり", "*ふたり", "さんにん", "*よにん", "ろくにん", "はちにん", "じゅうにん", "なんにん"] },
    { k: "枚", gloss: "flat things", cells: ["いちまい", "にまい", "さんまい", "よんまい", "ろくまい", "はちまい", "じゅうまい", "なんまい"] },
    { k: "個", gloss: "small objects", cells: ["*いっこ", "にこ", "さんこ", "よんこ", "*ろっこ", "*はっこ", "*じゅっこ", "なんこ"] },
    { k: "本", gloss: "long things", cells: ["*いっぽん", "にほん", "*さんぼん", "よんほん", "*ろっぽん", "*はっぽん", "*じゅっぽん", "*なんぼん"] },
    { k: "匹", gloss: "small animals", cells: ["*いっぴき", "にひき", "*さんびき", "よんひき", "*ろっぴき", "*はっぴき", "*じゅっぴき", "*なんびき"] },
    { k: "分", gloss: "minutes", cells: ["*いっぷん", "にふん", "*さんぷん", "*よんぷん", "*ろっぷん", "*はっぷん", "*じゅっぷん", "*なんぷん"] },
    { k: "歳", gloss: "years of age", cells: ["*いっさい", "にさい", "さんさい", "よんさい", "ろくさい", "*はっさい", "*じゅっさい", "なんさい"] },
    { k: "階", gloss: "floors", cells: ["*いっかい", "にかい", "*さんがい", "よんかい", "*ろっかい", "*はっかい", "*じゅっかい", "*なんがい"] },
    { k: "杯", gloss: "cups, glasses", cells: ["*いっぱい", "にはい", "*さんばい", "よんはい", "*ろっぱい", "*はっぱい", "*じゅっぱい", "*なんばい"] },
    { k: "回", gloss: "times, occasions", cells: ["*いっかい", "にかい", "さんかい", "よんかい", "*ろっかい", "*はっかい", "*じゅっかい", "なんかい"] },
    { k: "冊", gloss: "books", cells: ["*いっさつ", "にさつ", "さんさつ", "よんさつ", "ろくさつ", "*はっさつ", "*じゅっさつ", "なんさつ"] },
    { k: "台", gloss: "machines, vehicles", cells: ["いちだい", "にだい", "さんだい", "よんだい", "ろくだい", "はちだい", "じゅうだい", "なんだい"] },
    { k: "円", gloss: "yen", cells: ["いちえん", "にえん", "さんえん", "*よえん", "ろくえん", "はちえん", "じゅうえん", "なんえん"] },
  ],
  note: "The counter is not the hard part; 1, 6, 8 and 10 are, because the number doubles its consonant (いっ〜) and the counter answers by hardening it (ほん → ぽん). 3 and 何 soften it instead (さんぼん, なんぼん). 4 is よん everywhere except よっつ, よにん, よえん and よんぷん. 枚 and 台 sit here as the controls — they never change at all. Two loose ends: 二十歳 is はたち, and 三階 is さんがい or さんかい depending on who you ask.",
};

const BIG = {
  group: "Counting", title: "Hundreds and above", jp: "大数",
  rows: [
    ["百", "ひゃく", "100"],
    ["三百", "*さんびゃく", "300"],
    ["六百", "*ろっぴゃく", "600"],
    ["八百", "*はっぴゃく", "800"],
    ["千", "せん", "1,000"],
    ["三千", "*さんぜん", "3,000"],
    ["八千", "*はっせん", "8,000"],
    ["一万", "いちまん", "10,000"],
    ["十万", "じゅうまん", "100,000"],
    ["百万", "ひゃくまん", "1,000,000"],
    ["千万", "せんまん", "10,000,000"],
    ["一億", "いちおく", "100,000,000"],
  ],
  note: "The same 3-6-8 hardening as the counters below, one level up. The bigger trap is grouping: Japanese counts in ten-thousands, so 100,000 is 十万 — ten man, not a hundred thousand — and a written figure regroups every four digits, not every three. 万 and 億 always take 一 when they stand alone: 一万, 一億.",
};

/* こそあど. Four distances, six series — the one grid where the column, not the
   row, is the thing being learned. */
const KOSOADO = {
  group: "Asking", title: "This, that, that over there", jp: "こそあど",
  cols: ["こ · near me", "そ · near you", "あ · over there", "ど · which"],
  rows: [
    { k: "〜れ", gloss: "thing", cells: ["これ", "それ", "あれ", "どれ"] },
    { k: "〜の", gloss: "before a noun", cells: ["この", "その", "あの", "どの"] },
    { k: "〜こ", gloss: "place", cells: ["ここ", "そこ", "*あそこ", "どこ"] },
    { k: "〜ちら", gloss: "way, polite one", cells: ["こちら", "そちら", "あちら", "どちら"] },
    { k: "〜んな", gloss: "kind of", cells: ["こんな", "そんな", "あんな", "どんな"] },
    { k: "〜う", gloss: "manner", cells: ["こう", "そう", "*ああ", "どう"] },
  ],
  note: "これ stands alone, この needs a noun behind it — swapping them is the commonest mistake in the grid. そ is near the listener or already shared between you; あ is away from both of you. あそこ and ああ are the two cells that break their column's shape. こちら doubles as the polite \"this person\" and \"this way\".",
};

const QWORDS = {
  group: "Asking", title: "Question words", jp: "疑問詞",
  rows: [
    ["何", "*なに・なん", "what"],
    ["誰", "だれ", "who"],
    ["いつ", "いつ", "when"],
    ["何時", "*なんじ", "what time"],
    ["何人", "*なんにん", "how many people"],
    ["なぜ", "なぜ", "why — written, formal"],
    ["どうして", "どうして", "why — everyday"],
    ["いくら", "いくら", "how much it costs"],
    ["いくつ", "いくつ", "how many, how old"],
    ["どのくらい", "どのくらい", "how long, how far"],
  ],
  note: "何 is なに before most particles (何が, 何を) and なん before a counter, です or の — なんじ, なんにん, なんですか. なんで is the casual spoken why, below どうして. The ど- family (どこ, どれ, どう, どんな, どちら) sits in the grid above rather than being listed twice.",
};

const FAMILY = {
  group: "People", title: "Family", jp: "家族",
  cols: ["うち · your own", "そと · someone else's"],
  rows: [
    { k: "父", gloss: "father", cells: ["父|ちち", "お父さん|おとうさん"] },
    { k: "母", gloss: "mother", cells: ["母|はは", "お母さん|おかあさん"] },
    { k: "兄", gloss: "older brother", cells: ["兄|あに", "*お兄さん|おにいさん"] },
    { k: "姉", gloss: "older sister", cells: ["姉|あね", "*お姉さん|おねえさん"] },
    { k: "弟", gloss: "younger brother", cells: ["弟|おとうと", "弟さん|おとうとさん"] },
    { k: "妹", gloss: "younger sister", cells: ["妹|いもうと", "妹さん|いもうとさん"] },
    { k: "祖父", gloss: "grandfather", cells: ["祖父|そふ", "*おじいさん"] },
    { k: "祖母", gloss: "grandmother", cells: ["祖母|そぼ", "*おばあさん"] },
    { k: "夫", gloss: "husband", cells: ["夫|おっと", "*ご主人|ごしゅじん"] },
    { k: "妻", gloss: "wife", cells: ["妻|つま", "*奥さん|おくさん"] },
    { k: "子供", gloss: "child", cells: ["子供|こども", "お子さん|おこさん"] },
    { k: "両親", gloss: "parents", cells: ["両親|りょうしん", "*ご両親|ごりょうしん"] },
    { k: "家族", gloss: "family", cells: ["家族|かぞく", "*ご家族|ごかぞく"] },
  ],
  note: "Left column for your own family when talking to an outsider, right column for someone else's — and for addressing your own relatives face to face, which is why a child calls their father お父さん. The polite form is usually お〜さん, but the Sino-Japanese words take ご instead (ご両親, ご家族), 夫 and 妻 swap for different words entirely (ご主人, 奥さん), and 兄・姉 stretch their vowel on the way: あに → おにいさん, あね → おねえさん.",
};

/* Position words are nouns, not prepositions — which is the whole point of the
   chart: they hang off の and take a particle of their own, so "on the desk" is
   three words in the order 机の上. Grouped with the directions chart because in
   practice the two are used in one breath: 信号の前を右に曲がる. */
const PLACE = {
  group: "Directions", title: "Where it is", jp: "位置",
  rows: [
    ["上", "うえ", "on, above"],
    ["下", "した", "under, below"],
    ["前", "まえ", "in front of"],
    ["後ろ", "うしろ", "behind"],
    ["後", "*あと", "after — in time, not space"],
    ["左", "ひだり", "on the left"],
    ["右", "みぎ", "on the right"],
    ["中", "なか", "inside"],
    ["外", "そと", "outside"],
    ["隣", "となり", "next door to"],
    ["横", "よこ", "at the side of"],
    ["近く", "ちかく", "near, close to"],
    ["間", "あいだ", "between"],
    ["向かい", "むかい", "opposite, across from"],
  ],
  note: "Each one is a noun, so it takes の in front of it and a particle behind: 机の上に本があります — に for where a thing sits, で for where something happens (公園で遊ぶ). Three near-synonyms are not interchangeable: 隣 is immediately adjacent and usually the same kind of thing (家の隣), 横 is simply the side you are on, 近く is anywhere nearby. 後 is the one row that does not read the way its neighbour does — 後ろ is うしろ and means behind you in space, 後 alone is あと and means afterwards in time: 食事の後. None of these has a の-less short form; ここ・そこ・あそこ do that job, in the Asking tab.",
};

/* The directions you are given, rather than the ones you describe. Verbs and the
   landmarks they attach to share one chart because a real instruction needs
   both: 二つ目の信号を左に曲がってください. */
const DIRECTIONS = {
  group: "Directions", title: "Giving directions", jp: "道案内",
  rows: [
    ["まっすぐ", "まっすぐ", "straight ahead"],
    ["曲がる", "まがる", "to turn"],
    ["右に曲がる", "みぎにまがる", "turn right"],
    ["左に曲がる", "ひだりにまがる", "turn left"],
    ["渡る", "わたる", "to cross"],
    ["通る", "とおる", "to go along, pass through"],
    ["進む", "すすむ", "to carry on, go forward"],
    ["戻る", "もどる", "to go back"],
    ["着く", "つく", "to arrive"],
    ["道", "みち", "road, street"],
    ["角", "かど", "corner"],
    ["信号", "しんごう", "traffic light"],
    ["交差点", "こうさてん", "crossroads"],
    ["突き当たり", "つきあたり", "the end of the street"],
  ],
  note: "曲がる takes two particles at once and they do different jobs: を marks the landmark you turn at, に the direction you end up facing — 信号を右に曲がる, turn right at the light. 渡る and 通る take を for the thing you move across or along (道を渡る, 公園を通る) even though nothing is being acted on. Directions are handed out in the て form plus ください: まっすぐ行ってください, 二つ目の角を左に曲がってください. 曲がる・渡る・通る・戻る are all godan despite the る, so 曲がって, never 曲がえて; 進む is 進んで and 着く is 着いて.",
};

/* The four points are two vocabularies wearing the same kanji: the native word
   when it stands alone, the Sino-Japanese one the moment it is compounded. */
const COMPASS = {
  group: "Directions", title: "Compass points", jp: "方角",
  rows: [
    ["東", "ひがし", "east"],
    ["西", "にし", "west"],
    ["南", "みなみ", "south"],
    ["北", "きた", "north"],
    ["北東", "*ほくとう", "northeast"],
    ["北西", "*ほくせい", "northwest"],
    ["南東", "*なんとう", "southeast"],
    ["南西", "*なんせい", "southwest"],
    ["東西", "*とうざい", "east and west"],
    ["南北", "*なんぼく", "north and south"],
  ],
  note: "Standing alone they are native words — ひがし, にし, みなみ, きた. Compound them and every one swaps to its Sino-Japanese reading: 北東 is ほくとう, not きたひがし. North or south leads in a compound, the same order as English: northeast is 北東, and 東北 — the same two kanji the other way round — nearly always means the Tōhoku region. Reciting them, Japanese runs 東西南北: east, west, south, north. 東 turns up as とう in place names too, 東京 being the one everybody meets first.",
};

/* Station signage, which is why it is a chart and not a vocabulary card: a large
   station is navigated entirely by which 〜口 you are told to use. */
const EXITS = {
  group: "Directions", title: "Exits and gates", jp: "出入口",
  rows: [
    ["出口", "でぐち", "exit"],
    ["入口", "いりぐち", "entrance"],
    ["東口", "ひがしぐち", "east exit"],
    ["西口", "にしぐち", "west exit"],
    ["南口", "みなみぐち", "south exit"],
    ["北口", "きたぐち", "north exit"],
    ["中央口", "ちゅうおうぐち", "central exit"],
    ["改札口", "かいさつぐち", "ticket gate"],
    ["非常口", "ひじょうぐち", "emergency exit"],
  ],
  note: "口 alone is くち, a mouth or an opening, and it voices to ぐち the moment anything sits in front of it — every row here. The compass words keep their native readings in these, unlike the compounds in the chart above: ひがしぐち, not とうぐち. Worth the chart because the exits of a big station can be a ten-minute walk apart and nobody names the street, only the gate: 待ち合わせは北口で.",
};

/* The only charts here that hold transformations rather than words, and the one
   place a verb's class stops being trivia: get it wrong and you produce 食べって.
   Eight tables, not four: godan splits from the unpredictable ones because a
   single heading cannot say both "the ending decides this" and "the ending
   cannot tell you", and each form gets its own table so no two columns have to
   share a scroll on a phone.

   The rule lives in the row label, not the note — a reader should not have to
   diff 飲む against 飲んで to work out that む becomes んで. It cannot be a column
   instead: every cell in a matrix is a reading, and "む → んで" is not kana. The
   label repeats across the pair on purpose: it is what lines the two tables up.
   The 音便 names match the ones the conjugation view prints, so a chart and a
   card cannot disagree about 書いて. */
const GODAN_ROWS = [
  { k: "〜う → 〜って", kn: "〜う → 〜わない", kt: "〜う → 〜いたい", gloss: "buy", dict: "買う|かう", te: "買って|かって", nai: "*買わない|かわない", tai: "買いたい|かいたい" },
  { k: "〜つ → 〜って", kn: "〜つ → 〜たない", kt: "〜つ → 〜ちたい", gloss: "wait", dict: "待つ|まつ", te: "待って|まって", nai: "待たない|またない", tai: "待ちたい|まちたい" },
  { k: "〜る → 〜って", kn: "〜る → 〜らない", kt: "〜る → 〜りたい", gloss: "take", dict: "取る|とる", te: "取って|とって", nai: "取らない|とらない", tai: "取りたい|とりたい" },
  { k: "〜ぬ → 〜んで", kn: "〜ぬ → 〜なない", kt: "〜ぬ → 〜にたい", gloss: "die", dict: "死ぬ|しぬ", te: "死んで|しんで", nai: "死なない|しなない", tai: "死にたい|しにたい" },
  { k: "〜ぶ → 〜んで", kn: "〜ぶ → 〜ばない", kt: "〜ぶ → 〜びたい", gloss: "play", dict: "遊ぶ|あそぶ", te: "遊んで|あそんで", nai: "遊ばない|あそばない", tai: "遊びたい|あそびたい" },
  { k: "〜む → 〜んで", kn: "〜む → 〜まない", kt: "〜む → 〜みたい", gloss: "drink", dict: "飲む|のむ", te: "飲んで|のんで", nai: "飲まない|のまない", tai: "飲みたい|のみたい" },
  { k: "〜く → 〜いて", kn: "〜く → 〜かない", kt: "〜く → 〜きたい", gloss: "write", dict: "書く|かく", te: "書いて|かいて", nai: "書かない|かかない", tai: "書きたい|かきたい" },
  { k: "〜ぐ → 〜いで", kn: "〜ぐ → 〜がない", kt: "〜ぐ → 〜ぎたい", gloss: "swim", dict: "泳ぐ|およぐ", te: "泳いで|およいで", nai: "泳がない|およがない", tai: "泳ぎたい|およぎたい" },
  { k: "〜す → 〜して", kn: "〜す → 〜さない", kt: "〜す → 〜したい", gloss: "speak", dict: "話す|はなす", te: "話して|はなして", nai: "話さない|はなさない", tai: "話したい|はなしたい" },
];

/* たい shares this table with て rather than getting its own: the verbs that
   surprise you before て are the same four, and they surprise you the same way.
   ある is the one that would have to be added, and it is regular here —
   ありたい is grammatical, merely something nobody says about a thing. */
const OTHER_ROWS = [
  { k: "〜る → 〜て", kt: "〜る → 〜たい", gloss: "ichidan · drop る", dict: "食べる|たべる", te: "食べて|たべて", tai: "食べたい|たべたい" },
  { k: "する → して", kt: "する → したい", gloss: "do", dict: "する", te: "*して", tai: "*したい" },
  { k: "来る → 来て", kt: "来る → 来たい", gloss: "come", dict: "来る|くる", te: "*来て|きて", tai: "*来たい|きたい" },
  { k: "行く → 行って", kt: "行く → 行きたい", gloss: "go", dict: "行く|いく", te: "*行って|いって", tai: "行きたい|いきたい" },
];

/* The ない irregulars are not the て irregulars, so they get their own rows
   rather than another column on OTHER_ROWS. ある has an unremarkable あって and
   no ない form at all; 行く, the one verb the て chart calls a liar, takes
   〜く → 〜かない like every other godan verb and is listed to be crossed off. */
const NAI_ROWS = [
  { k: "〜る → 〜ない", gloss: "ichidan · drop る", nai: "食べない|たべない" },
  { k: "する → しない", gloss: "do", nai: "*しない" },
  { k: "来る → 来ない", gloss: "come", nai: "*来ない|こない" },
  { k: "行く → 行かない", gloss: "go", nai: "行かない|いかない" },
  { k: "ある → ない", gloss: "be · inanimate", nai: "*ない" },
];

/** One side of a set: the same rows, one reading wide. Which label a row shows
 *  varies with the chart, because the rule is the label: the て table says
 *  〜く → 〜いて where the ない table says 〜く → 〜かない. */
const oneCol = (rows, key, label = "k") => rows.map((r) => ({ k: r[label], gloss: r.gloss, cells: [r[key]] }));

const GODAN_DICT = {
  group: "Verbs", title: "Dictionary forms, ending by ending", jp: "辞書形",
  cols: ["dictionary form"], rows: oneCol(GODAN_ROWS, "dict"),
  note: "Every verb's dictionary form ends in one of nine kana, all from the う row — う, つ, る, ぬ, ぶ, む, く, ぐ, す — which is why this chart has nine rows and no more. Godan (う-verb) only, and only that last kana changes; everything in front of it is untouched. The row label already gives away where each one lands; the て forms themselves are the table below, in the same order.",
};

const GODAN_TE = {
  group: "Verbs", title: "The て form, ending by ending", jp: "音便",
  cols: ["て form"], rows: oneCol(GODAN_ROWS, "te"),
  note: "The three sound changes have names the conjugation view also uses: って is 促音便, んで is 撥音便, いて and いで are イ音便. す is not one of them — 話して is simply the い-stem plus て, no change at all. Two things fall out free: swap the final て for た and you have the past tense (書いて → 書いた, 飲んで → 飲んだ), and the only verb that ignores its own ending is 行く, in the charts below.",
};

const OTHER_DICT = {
  group: "Verbs", title: "Dictionary forms the ending cannot classify", jp: "一段・不規則",
  cols: ["dictionary form"], rows: oneCol(OTHER_ROWS, "dict"),
  note: "An ichidan verb has no sound change to find: drop る, add て. 食べる → 食べて, 見る → 見て, never 食べって. The trap is that godan verbs end in る too and nothing in the spelling separates them — 帰る, 走る, 入る and 切る all end in える or いる and are every one of them godan, so 帰って, not 帰えて. The class is learned with the word, not read off the ending.",
};

const OTHER_TE = {
  group: "Verbs", title: "て forms the ending cannot predict", jp: "一段・不規則の音便",
  cols: ["て form"], rows: oneCol(OTHER_ROWS, "te"),
  note: "する and 来る drop る like an ichidan verb but shift their stem on the way, to し and き. 行く is the single verb in the language that lies about its ending: the く rule two charts above predicts 行いて, the real form is 行って.",
};

const GODAN_NAI = {
  group: "Verbs", title: "The ない form, ending by ending", jp: "ない形",
  cols: ["ない form"], rows: oneCol(GODAN_ROWS, "nai", "kn"),
  note: "Nine endings, nine clean swaps: the last kana drops to its あ-row partner and ない follows — く to か, む to ま, る to ら. Nothing fuses, so this stem is easier than the 音便 one. う is the single break, 買わない and never 買あない, left from when the verb ended in -wu. The same あ-stem (未然形) carries the passive 買われる and the causative 買わせる, so the column is worth more than one form. And ない is an い-adjective, which is what makes the past negative 飲まなかった rather than 飲まないた. 行く, the one verb that lies about its て form, tells the truth here: 行かない.",
};

const OTHER_NAI = {
  group: "Verbs", title: "ない forms, verb by verb", jp: "一段・不規則のない形",
  cols: ["ない form"], rows: oneCol(NAI_ROWS, "nai"),
  note: "An ichidan verb has one stem and uses it for everything: drop る, add ない. する keeps the same し it gives して. 来る does not — the reading moves to こ before ない where て takes き, so 来ない is こない and 来て is きて, one kanji and two readings with only the furigana to separate them. ある is the real exception in this table: あらない does not exist, the negative is bare ない, and only the polite ありません behaves. Everything else here is regular once you know the class, which is the whole difficulty — the class is learned with the word.",
};

const GODAN_TAI = {
  group: "Verbs", title: "The たい form, ending by ending", jp: "たい形",
  cols: ["たい form"], rows: oneCol(GODAN_ROWS, "tai", "kt"),
  note: "Nine endings, nine swaps to the い row, and nothing fuses on the way — the kana you write is the kana you say, 書きたい and never 書いたい. This is the stem ます hangs off too (連用形, the ます-stem), so 飲みたい and 飲みます are the same step taken twice, and it is the stem the 音便 table above was built on before the sound changes chewed it up: す is the ending where the two tables still agree, because 話して was only ever 話し plus て. What comes out is an い-adjective rather than a verb, so it negates and pasts at the tail — 飲みたくない, 飲みたかった, never 飲みたいない. Say it about yourself: someone else's want is 飲みたがっている. And the object may take が as readily as を — 水が飲みたい is the more traditional of the two.",
};

const OTHER_TAI = {
  group: "Verbs", title: "たい forms, verb by verb", jp: "一段・不規則のたい形",
  cols: ["たい form"], rows: oneCol(OTHER_ROWS, "tai", "kt"),
  note: "The same four verbs as the 音便 table earlier in the tab, behaving the same way: drop る for an ichidan verb, and する and 来る shift to し and き exactly as they do before て. That makes 来 the kanji to watch across the tab — 来たい is きたい like 来て, not the こない that ない takes. 行く is here only to be crossed off: the verb that lies about its て form is honest about its い-stem, so 行きたい, never 行ったい. したい is worth more than one row, too, since every noun + する verb inherits it: 勉強したい, 電話したい, 予約したい.",
};

/* The one chart in this tab that is not a stem. 〜てもいい is the て form plus a
   fixed tail, so there is nothing per-ending to tabulate — every row here would
   repeat the て chart. What is worth a table is the family: the request, the
   permission, the exemption and the refusal, one worked example each, and a
   different sound change under every one so the point that the tail does not
   care which て it gets is made by the rows rather than by the note. */
const PERMISSION = {
  group: "Verbs", title: "Asking permission, and refusing it", jp: "許可・禁止",
  cols: ["example"],
  rows: [
    { k: "〜てもいいですか", gloss: "drink · may I?", cells: ["飲んでもいいですか|のんでもいいですか"] },
    { k: "〜てもいいです", gloss: "eat · you may", cells: ["食べてもいいです|たべてもいいです"] },
    { k: "〜ても構いません", gloss: "speak · I don't mind if you", cells: ["話しても構いません|はなしてもかまいません"] },
    { k: "〜なくてもいいです", gloss: "go · you don't have to", cells: ["行かなくてもいいです|いかなくてもいいです"] },
    { k: "〜てはいけません", gloss: "swim · you must not", cells: ["*泳いではいけません|およいでわいけません"] },
  ],
  note: "Nothing new to conjugate: every tail here bolts onto a form the charts above already give you. て plus も plus いい — literally “even if you drink, it is good” — so 飲んで, 食べて and 泳いで come straight off the 音便 tables, endings and all. なくてもいい is built from the other stem: ない is an い-adjective, so it goes ない → なくて the way 高い goes 高くて, giving 行かない → 行かなくてもいい. The flagged reading is not a typo — the は in 〜ては is the topic particle and is said わ, およいでわいけません, and in speech it contracts: 泳いじゃいけない, 食べちゃだめ. Drop です and いけません for the plain forms 食べてもいい and 泳いではいけない. It is not verbs only, either: い-adjectives take くてもいい (高くてもいいです) and nouns and な-adjectives take でもいい (学生でもいいです).",
};

/* Grouped by subject, and the Charts view derives its tab row from this order —
   so a chart moves tabs by editing its `group`, and the tabs stay in the order
   their first chart appears. Notes that say "above" or "below" only ever point
   inside their own group, because that is all one tab shows. */
export const CHARTS = [
  HIRAGANA, KATAKANA, YOON_HIRA, YOON_KATA,
  DOW, MONTHS, DATES, RELTIME, HOURS, DURATION,
  DIGITS, BIG, COUNTERS,
  KOSOADO, QWORDS,
  FAMILY,
  PLACE, DIRECTIONS, COMPASS, EXITS,
  GODAN_DICT, GODAN_TE, OTHER_DICT, OTHER_TE, GODAN_NAI, OTHER_NAI, GODAN_TAI, OTHER_TAI, PERMISSION,
];

export const GROUPS = [...new Set(CHARTS.map((c) => c.group))];

/** Split a reading cell into its parts. One parser, so the view and the test
 *  agree about what "*一昨日|おととい" means. */
export function cell(raw) {
  const irr = raw[0] === "*";
  const s = irr ? raw.slice(1) : raw;
  const i = s.indexOf("|");
  return { ja: i < 0 ? null : s.slice(0, i), kana: i < 0 ? s : s.slice(i + 1), irr };
}

/** Romaji for display: derived, with the reading separator given room to breathe. */
export const read = (kana) => romaji(kana).replace(/・/g, " · ");

/** A chart flattened into quiz questions: every reading the table holds, with
 *  whatever the table prints beside it as the prompt. In a matrix that is the
 *  row label crossed with its column heading — 階 × 3 — which is the grid's
 *  whole lesson; in a list it is the kanji, with the gloss underneath. A list
 *  row whose "kanji" is just its kana (いつ, いくら) has no reading to ask for,
 *  so the English becomes the prompt and the kana becomes the answer.
 *
 *  Every question carries the chart it came from, because a tab-wide drill
 *  still has to take its wrong answers from the right table: にちようび is no
 *  kind of distractor for 三階. */
export function chartItems(chart) {
  if (chart.cols) {
    return chart.rows
      .flatMap((r) =>
        r.cells.flatMap((raw, i) => {
          /* A hole in the grid holds no reading, so it asks nothing. */
          if (raw === GAP) return [];
          const { ja, kana, irr } = cell(raw);
          return [{ chart: chart.title, ask: r.k, en: false, blind: !!chart.blind, sub: [r.gloss, chart.cols[i]].filter(Boolean).join(" · "), ja, kana, irr }];
        }))
      /* The verb tables put the rule in the row label, and two of those labels
         spell their own cell — "する → して" asked for して. Nothing to answer,
         so it is not a question. */
      .filter((it) => !it.ask.includes(it.kana));
  }
  return chart.rows.map(([ja, raw, gloss]) => {
    const { kana, irr } = cell(raw);
    return ja === kana
      ? { chart: chart.title, ask: gloss, en: true, sub: "", ja: null, kana, irr }
      : { chart: chart.title, ask: ja, en: false, sub: gloss, ja, kana, irr };
  });
}

/** A run's questions, drawn round-robin from the charts the items came from
 *  rather than flat: the Counters grid holds 112 of the Counting tab's 134
 *  readings, so an even sample of the pool would be twelve counters calling
 *  itself a quiz on the tab. Given one chart it is a plain shuffle. */
export function quizQueue(items, len) {
  const decks = new Map();
  for (const it of items) decks.set(it.chart, [...(decks.get(it.chart) || []), it]);
  const piles = [...decks.values()].map((d) => shuffle([...d]));
  const out = [];
  while (out.length < len && piles.some((p) => p.length)) {
    for (const p of piles) {
      if (!p.length) continue;
      out.push(p.pop());
      if (out.length === len) break;
    }
  }
  /* Dealt one per chart, so without this the run cycles table by table and the
     next question's subject is always predictable. */
  return shuffle(out);
}

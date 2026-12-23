/* Shared presentational parts. Nothing here reads storage, calls the network or
   knows what a view is: they take props and draw. Every other component file
   pulls from here, which is what keeps one chip from drifting into four. */
import { Children, useEffect, useRef } from "react";
import { Trash2 } from "lucide-react";
import { C, ROLE_COLOR, MINCHO, MONO, T, JP, RUBY, S, P } from "./theme.js";
import { columns, GODAN, romaji, typeLabel } from "./engine.js";
import { wordAccuracy } from "./stats.js";

/* ============================================================
   LANGUAGE
   The page is English with Japanese all through it, and a screen reader picks its
   voice from `lang`: unmarked, the English voice skips the Japanese or spells it.
   Something wholly Japanese carries lang="ja" itself. This is for a label or a
   sentence with Japanese part-way through it. One span around the lot, so it stays
   a single item inside a flex row.
   ============================================================ */
const JAPANESE = /([\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]+)/;

function Mixed({ children }) {
  const text = [].concat(children).join("");
  if (!JAPANESE.test(text)) return text;
  return <span>{text.split(JAPANESE).map((part, i) => (i % 2 ? <span key={i} lang="ja">{part}</span> : part))}</span>;
}

/* ============================================================
   SCRIPT RENDERING — furigana / kanji / kana
   Furigana is aligned to the kanji only: 食べ reads た over 食,
   never たべ smeared across both characters.
   ============================================================ */
function Word({ text, kana, mode, ruby = RUBY.md, rubyColor = C.muted, reserve = false }) {
  const cols = columns(text, kana, mode);
  const showRuby = mode === "furigana" && (reserve || cols.some((c) => c.ruby));
  /* inline-block, not inline-flex: a flex box hands out its FIRST line's
     baseline, which with furigana on is the ruby — so a gloss set `baseline`
     beside a word rode up level with the kana instead of sitting on the kanji.
     An inline-block hands out its LAST line's. Same box, same size. */
  /* The columns are for the eye. Read aloud in order they come out as た・食・べる,
     so a screen reader is given the word whole and skips them. `lang` goes on the
     glyphs and not on the box: it picks the fallback font, and the box takes its
     line height from that. */
  const split = cols.length > 1 || showRuby;
  return (
    <span style={{ display: "inline-block", whiteSpace: "nowrap", position: "relative" }}>
      {split && <span className="kd-sr" lang="ja">{cols.map((c) => c.base).join("")}</span>}
      {cols.map((c, i) => (
        <span key={i} lang="ja" aria-hidden={split || undefined} style={{ display: "inline-block", textAlign: "center", verticalAlign: "baseline" }}>
          {showRuby && (
            <span style={{ display: "block", fontSize: ruby, lineHeight: 1.1, height: "1.25em", color: rubyColor, whiteSpace: "nowrap", letterSpacing: ".02em" }}>
              {c.ruby || "\u00a0"}
            </span>
          )}
          <span style={{ display: "block", lineHeight: 1.2 }}>{c.base}</span>
        </span>
      ))}
    </span>
  );
}

/* ============================================================
   ENTER
   On a Japanese keyboard the first Enter accepts the conversion on offer, and
   submitting on it sends a half-typed answer. `isComposing` says so everywhere but
   Safari, which ends the composition first and leaves only the key code, 229.
   ============================================================ */
const onEnter = (submit) => (e) => {
  if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229) submit();
};

/* ============================================================
   五段 ladder — the literal "five rows" a godan stem walks through
   ============================================================ */
function Ladder({ row, active }) {
  const g = GODAN[row];
  if (!g) return null;
  const cells = [
    { k: g.a, tag: "a" },
    { k: g.i, tag: "i" },
    { k: row, tag: "u" },
    { k: g.e, tag: "e" },
    { k: g.o, tag: "o" },
  ];
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 2 }}>
      {cells.map((c) => {
        const on = c.k === active;
        return (
          <div key={c.tag} style={{ textAlign: "center", width: 34 }}>
            <div lang="ja"
              style={{
                fontFamily: MINCHO, fontSize: JP.md, lineHeight: "34px", height: 34,
                color: on ? C.panel : C.muted,
                background: on ? C.stem : "transparent",
                border: "1px solid " + (on ? C.stem : C.ruleSoft),
                transition: "background .18s, color .18s",
              }}
            >{c.k}</div>
            <div className="kd-micro" style={{ letterSpacing: ".14em", color: on ? C.stem : C.muted, marginTop: S[1] }}>{c.tag.toUpperCase()}</div>
          </div>
        );
      })}
    </div>
  );
}

/* ============================================================
   MORPHEME STRIP — shared by the study view, the stack builder
   and the quiz reveal.
   ============================================================ */
function Strip({ segs, script, size = JP.strip, ruby = RUBY.strip, onPick, activeIdx, glosses: showGlosses = true, romaji: showRomaji = false }) {
  return (
    <div style={{ display: "flex", gap: S[1], flexWrap: "wrap", alignItems: "flex-end" }}>
      {segs.map((s, i) => {
        const col = ROLE_COLOR[s.role];
        const on = activeIdx === i;
        const Tag = onPick ? "button" : "div";
        return (
          <Tag key={i} className={onPick ? "kd-btn kd-tile" : undefined}
            onClick={onPick ? () => onPick(on ? null : i) : undefined}
            style={{ textAlign: "center", padding: 0 }}>
            <div style={{
              fontFamily: MINCHO, fontSize: size, color: col, padding: "0 5px 2px",
              borderBottom: "2px solid " + (on || !onPick ? col : "transparent"),
            }}>
              <Word text={s.text} kana={s.kana} mode={script} ruby={ruby} rubyColor={col} reserve />
            </div>
            {showRomaji && (
              <div style={{ fontFamily: MONO, fontSize: T.micro, color: C.muted, marginTop: S[1] }}>{romaji(s.kana)}</div>
            )}
            {showGlosses && (
              <div className="kd-gloss" style={{
                marginTop: S[1],
                color: on ? C.panel : col, background: on ? col : "transparent",
                border: "1px solid " + col,
              }}><Mixed>{s.gloss}</Mixed></div>
            )}
          </Tag>
        );
      })}
    </div>
  );
}


/* ============================================================
   CHIP — the app's one toggle. Selected is a filled accent, unselected is
   an outline. Used for forms, presets, word classes, filters and quiz
   options, which between them had four different paddings before this.
   Its text goes through Mixed because the labels do mix: て-form, する verb.
   ============================================================ */
function Chip({ on, onClick, accent = C.aux, ink = false, className = "", style, children, ...rest }) {
  const fill = ink ? C.ink : accent;
  return (
    <button className={"kd-btn kd-form-chip " + className} onClick={onClick} aria-pressed={on}
      style={{
        border: "1px solid " + (on ? fill : C.rule),
        background: on ? fill : "transparent",
        color: on ? C.panel : C.ink,
        padding: P.chip, fontSize: T.fine, textAlign: "left",
        ...style,
      }} {...rest}>{Children.map(children, (c) => (typeof c === "string" ? <Mixed>{c}</Mixed> : c))}</button>
  );
}

/* ============================================================
   ROWS
   A row opens on a click anywhere in it, which a keyboard cannot do. The word is
   therefore a real button. It has no handler: pressing it is a click, and the click
   reaches the row like any other. Wrapping the whole row in a button instead would
   put the play and delete buttons inside one, which is not allowed.
   ============================================================ */
function RowWord({ current, ...word }) {
  return (
    <button className="kd-btn kd-open" aria-current={current ? "true" : undefined}>
      <Word {...word} ruby={RUBY.sm} />
    </button>
  );
}

function DeckRow({ word: w, on, script, onOpen, onDelete }) {
  return (
    <div className="kd-row" onClick={onOpen}
      style={{
        display: "flex", alignItems: "center", gap: S[3], padding: P.row, cursor: "pointer",
        borderBottom: "1px solid " + C.ruleSoft,
        borderLeft: "3px solid " + (on ? C.stem : "transparent"),
        background: on ? C.panelAlt : "transparent",
      }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontFamily: MINCHO, fontSize: JP.md }}>
          <RowWord current={on} text={w.word} kana={w.reading} mode={script} rubyColor={on ? C.stem : C.muted} />
        </div>
        <div style={{ fontFamily: MONO, fontSize: T.micro, color: C.muted, letterSpacing: ".05em", marginTop: 1 }}>
          {romaji(w.reading)} · <span lang="ja">{typeLabel(w.type)}</span>
        </div>
        {w.meaning && <div style={{ fontSize: T.fine, color: C.muted, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{w.meaning}</div>}
      </div>
      <button className="kd-btn kd-del" title={"Delete " + w.word}
        onClick={(e) => { e.stopPropagation(); onDelete(); }}
        style={{ padding: S[1] + 2, margin: -2, lineHeight: 0 }}>
        <Trash2 size={13} />
      </button>
    </div>
  );
}

/* ============================================================
   NOTICE
   Something about the learner's data that needs them. It stays put until the
   cause is gone — a toast that fades is how a failed save goes unnoticed.
   ============================================================ */
function Notice({ title, children, actions = [] }) {
  return (
    <div className="kd-note" role="alert" style={{ borderLeftColor: C.stem, color: C.ink }}>
      <div className="kd-micro" style={{ color: C.stem }}>{title}</div>
      <div style={{ marginTop: S[1] }}>{children}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: S[2], marginTop: S[2] }}>
        {actions.map(([label, onClick]) => (
          <button key={label} className="kd-btn" onClick={onClick}
            style={{ border: "1px solid " + C.ink, background: C.panel, color: C.ink, padding: P.btn, fontSize: T.fine }}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ============================================================
   CONFIRM MODAL
   Used for interruptions that are not anchored to a spot on the page.
   Row-level actions keep their inline confirmations instead.
   ============================================================ */
/* Escape closes, and the page behind holds still while a modal is up. Shared by
   both modals so the two cannot drift apart. */
function useModalDismiss(onClose) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => { if (e.key === "Escape") closeRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, []);
}

/* Focus for a dialog that can be taller than the screen. autoFocus would scroll to
   the button, which is the last thing in it, and the list would open at its end. */
const focusInPlace = (button) => button?.focus({ preventScroll: true });

function ConfirmModal({ eyebrow, stat, statLabel, body, confirmLabel, cancelLabel, onConfirm, onCancel }) {
  useModalDismiss(onCancel);

  return (
    <div className="kd-scrim" onClick={onCancel}>
      <div className="kd-modal" role="dialog" aria-modal="true" aria-label={body} onClick={(e) => e.stopPropagation()}>
        <div className="kd-micro" style={{ color: C.stem }}>{eyebrow}</div>

        {stat && (
          <div style={{ display: "flex", alignItems: "baseline", gap: S[2], marginTop: S[3] }}>
            <span style={{ fontFamily: MINCHO, fontSize: JP.figure, lineHeight: 1, color: C.ink }}><Mixed>{stat}</Mixed></span>
            <span className="kd-micro" style={{ letterSpacing: ".16em" }}><Mixed>{statLabel}</Mixed></span>
          </div>
        )}

        <div style={{ fontSize: T.base, lineHeight: 1.6, marginTop: S[3], color: C.ink }}>{body}</div>

        <div style={{ display: "flex", gap: S[2], marginTop: S[4] }}>
          <button className="kd-btn" onClick={onConfirm}
            style={{ flex: 1, background: C.stem, color: C.panel, padding: P.wide, fontSize: T.base }}>
            {confirmLabel}
          </button>
          <button className="kd-btn" onClick={onCancel} autoFocus
            style={{ flex: 1, border: "1px solid " + C.ink, background: C.panel, color: C.ink, padding: P.wide, fontSize: T.base }}>
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   WHAT'S NEW
   The same frame as the confirm modal, because it is the same kind of
   interruption — except there is nothing to decide, so it is acknowledged
   rather than confirmed. Shown once per version, by App.
   ============================================================ */
function WhatsNew({ version, entries, onClose }) {
  useModalDismiss(onClose);
  const many = entries.length > 1;

  return (
    <div className="kd-scrim" onClick={onClose}>
      <div className="kd-modal" role="dialog" aria-modal="true" aria-label={"What is new in version " + version}
           onClick={(e) => e.stopPropagation()}>
        <div className="kd-micro" style={{ color: C.stem }}>UPDATED · {version}</div>

        {entries.map((entry) => (
          <div key={entry.version} style={{ marginTop: S[4] }}>
            {/* The version only earns a line of its own when there is more than
                one to tell apart — otherwise the eyebrow above already said it. */}
            {many && (
              <div className="kd-micro" style={{ letterSpacing: ".16em", color: C.muted }}>{entry.version}</div>
            )}
            <ul style={{ margin: many ? S[2] + "px 0 0" : 0, paddingLeft: 18, fontSize: T.base, lineHeight: 1.6, color: C.ink }}>
              {entry.changes.map((change, i) => (
                <li key={i} style={{ marginTop: i ? S[2] : 0 }}><Mixed>{change}</Mixed></li>
              ))}
            </ul>
          </div>
        ))}

        <button className="kd-btn" onClick={onClose} ref={focusInPlace}
          style={{ width: "100%", marginTop: S[4], background: C.stem, color: C.panel, padding: P.wide, fontSize: T.base }}>
          Got it
        </button>
      </div>
    </div>
  );
}

function Brief({ days, count, script, stats, onDrill, onClose }) {
  useModalDismiss(onClose);

  return (
    <div className="kd-scrim" onClick={onClose}>
      <div className="kd-modal" role="dialog" aria-modal="true"
           aria-label={"New words since your last brief: " + count}
           onClick={(e) => e.stopPropagation()}>
        <div className="kd-micro" style={{ color: C.stem }}>
          BRIEF · {count} NEW WORD{count === 1 ? "" : "S"}
        </div>

        {days.map((g) => (
          <div key={g.day} style={{ marginTop: S[4] }}>
            <div className="kd-micro" style={{ letterSpacing: ".16em", color: C.muted }}>{g.label}</div>
            <div style={{ display: "grid", gap: S[2], marginTop: S[2] }}>
              {g.words.map((w) => {
                /* Nothing drilled reads as nothing, not as 0 of 0 — an unasked
                   word has no accuracy, which is not the same as a bad one. */
                const a = wordAccuracy(stats, w);
                return (
                  <div key={w.id} style={{ display: "flex", alignItems: "baseline", gap: S[2], flexWrap: "wrap" }}>
                    <span style={{ fontSize: JP.sm }}>
                      <Word text={w.word} kana={w.reading} mode={script} />
                    </span>
                    <span style={{ fontSize: T.sm, color: C.ink, flex: "1 1 120px", minWidth: 0 }}>{w.meaning}</span>
                    <span lang="ja" style={{ fontFamily: MINCHO, fontSize: T.fine, color: C.aux }}>{typeLabel(w.type)}</span>
                    {a.n > 0 && (
                      <span style={{ fontFamily: MONO, fontSize: T.micro, color: a.ok * 10 < a.n * 6 ? C.stem : C.aux }}>
                        {a.ok}/{a.n}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        {/* Both buttons close, and closing is what marks the brief read — so
            drilling counts as having read it, which is the whole point of it. */}
        <div style={{ display: "flex", gap: S[2], marginTop: S[4] }}>
          <button className="kd-btn" onClick={onDrill}
            style={{ flex: 1, background: C.stem, color: C.panel, padding: P.wide, fontSize: T.base }}>
            Drill these
          </button>
          <button className="kd-btn" onClick={onClose} ref={focusInPlace}
            style={{ flex: 1, border: "1px solid " + C.ink, background: C.panel, color: C.ink, padding: P.wide, fontSize: T.base }}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

export { onEnter, Mixed, Word, Ladder, Strip, Chip, RowWord, DeckRow, Notice, ConfirmModal, WhatsNew, Brief };

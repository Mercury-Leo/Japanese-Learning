import { useState, useRef } from "react";
import { Download, Upload } from "lucide-react";

import { C, S } from "./theme.js";
import { cleanWord, deckFile } from "./deck.js";
import { mergeStored } from "./stats.js";
import { saveFile } from "./storage.js";

/* ============================================================
   EXPORT / IMPORT
   ============================================================ */
function DeckTools({ words, stats, onImport }) {
  const [note, setNote] = useState(null);
  const fileRef = useRef(null);

  function exportDeck() {
    try {
      saveFile("kotoba-deck.json", deckFile(words, stats));
      setNote({ kind: "ok", text: "Saved kotoba-deck.json with " + words.length + " entries." });
    } catch {
      setNote({ kind: "bad", text: "This browser blocked the download. Copy the JSON instead." });
    }
  }

  async function copyDeck() {
    try {
      await navigator.clipboard.writeText(deckFile(words, stats));
      setNote({ kind: "ok", text: "Deck JSON copied to the clipboard." });
    } catch {
      setNote({ kind: "bad", text: "Clipboard access was refused. Use Export instead." });
    }
  }

  function readFile(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const incoming = Array.isArray(parsed) ? parsed : parsed.words;
        if (!Array.isArray(incoming)) throw new Error("shape");
        /* The same gate the stored deck goes through. The id is always new, so an
           import can never collide with a word already here. */
        const clean = incoming.map(cleanWord).filter(Boolean)
          .map((w) => ({ addedAt: Date.now(), ...w, id: "i" + Math.random().toString(36).slice(2, 9) }));
        if (!clean.length) throw new Error("empty");
        /* Sanitised through the same gate as stored values — an import file is just as
           untrusted as localStorage. */
        const incomingStats = parsed && parsed.stats ? mergeStored(parsed.stats) : null;
        const added = onImport(clean, incomingStats);
        setNote({ kind: "ok", text: "Added " + added + " of " + clean.length + (clean.length - added > 0 ? " — the rest were already in the deck." : ".") });
      } catch {
        setNote({ kind: "bad", text: "That file is not a deck export — it needs a words array of entries." });
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  const link = { display: "flex", alignItems: "center", gap: S[1], letterSpacing: ".14em" };
  return (
    <div style={{ marginTop: S[3] }}>
      <div style={{ display: "flex", gap: S[3], flexWrap: "wrap", alignItems: "center" }}>
        <button className="kd-btn kd-act" onClick={exportDeck} style={link}><Download size={11} /> EXPORT</button>
        <button className="kd-btn kd-act" onClick={() => fileRef.current && fileRef.current.click()} style={link}><Upload size={11} /> IMPORT</button>
        <button className="kd-btn kd-act" onClick={copyDeck} style={link}>COPY JSON</button>
        <input ref={fileRef} type="file" accept="application/json,.json" onChange={readFile} style={{ display: "none" }} />
      </div>
      {note && (
        <div className="kd-note" style={{ marginTop: S[2], borderLeftColor: note.kind === "ok" ? C.aux : C.stem }}>{note.text}</div>
      )}
    </div>
  );
}

export default DeckTools;

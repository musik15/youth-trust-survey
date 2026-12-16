import { Fragment, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "../lib/hooks.js";

const GLYPHS = "{}()<>/\\=+*;:#_[]&%";
const rand = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];

const HOVER_REACH = 2; // letters on each side of the pointer that react
const HOVER_STAGGER = 45; // ms between the letter under the pointer and each neighbour
const HOVER_TIME = 260; // ms a letter flickers before it turns back

// On load every character resolves from left to right. Until its turn, a few characters
// ahead of the cursor flicker through code-like glyphs. After that, moving the mouse over the
// text makes the letters under the pointer (and a few neighbours) flicker the same way for a
// moment and settle back. The final text is always rendered (hidden) so the layout never shifts,
// and screen readers get the real text.
export default function ScrambleText({ text, delay = 0, perChar = 55, window: win = 3 }) {
  const reduced = useReducedMotion();
  const chars = Array.from(text);
  // Letters are grouped into words so a line never breaks in the middle of a word.
  const words = [];
  chars.forEach((c, i) => {
    if (c === " ") {
      words.push(null);
    } else {
      if (words.length === 0 || words[words.length - 1] === null) words.push([]);
      words[words.length - 1].push({ c, i });
    }
  });
  const groups = [];
  words.forEach((w) => {
    if (w) groups.push(w);
  });
  const [state, setState] = useState(() => ({ done: reduced ? chars.length : 0, glyphs: {} }));
  const [hot, setHot] = useState({}); // index -> glyph shown on hover
  const settled = useRef(reduced);
  const active = useRef(new Map()); // index -> { from, until }
  const timer = useRef(0);

  useEffect(() => {
    settled.current = reduced;
    active.current.clear();
    clearInterval(timer.current);
    timer.current = 0;
    setHot({});
    if (reduced) {
      setState({ done: chars.length, glyphs: {} });
      return;
    }
    let raf;
    const start = performance.now() + delay;
    let lastFlicker = 0;
    let glyphs = {};
    const tick = (now) => {
      const t = now - start;
      if (t < 0) return void (raf = requestAnimationFrame(tick));
      const done = Math.min(chars.length, Math.floor(t / perChar));
      if (now - lastFlicker > 60 || done !== state.done) {
        lastFlicker = now;
        glyphs = {};
        for (let i = done; i < Math.min(chars.length, done + win); i++) glyphs[i] = rand();
        setState({ done, glyphs });
      }
      if (done < chars.length) raf = requestAnimationFrame(tick);
      else {
        setState({ done: chars.length, glyphs: {} });
        settled.current = true;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(timer.current);
      timer.current = 0;
      active.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, delay, perChar, win, reduced]);

  // Runs only while some letter is flickering.
  const step = () => {
    const now = performance.now();
    const next = {};
    for (const [i, { from, until }] of active.current) {
      if (now >= until) active.current.delete(i);
      else if (now >= from) next[i] = rand();
    }
    setHot(next);
    if (!active.current.size) {
      clearInterval(timer.current);
      timer.current = 0;
    }
  };

  const poke = (i) => {
    if (reduced || !settled.current) return;
    const now = performance.now();
    for (let o = -HOVER_REACH; o <= HOVER_REACH; o++) {
      const j = i + o;
      if (j < 0 || j >= chars.length || chars[j] === " ") continue;
      const from = now + Math.abs(o) * HOVER_STAGGER;
      active.current.set(j, { from, until: from + HOVER_TIME });
    }
    if (!timer.current) timer.current = setInterval(step, 55);
  };

  return (
    <span className="scramble">
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {groups.map((w, wi) => (
          <Fragment key={wi}>
          <span className="word">
            {w.map(({ c, i }) => {
              const resolved = i < state.done;
              const glyph = !resolved ? state.glyphs[i] : hot[i];
              return (
                <span className="slot" key={i} onPointerEnter={(e) => e.pointerType === "mouse" && poke(i)}>
                  <span className={resolved && !hot[i] ? "ghost on" : "ghost"}>{c}</span>
                  {glyph && <span className={hot[i] ? "glyph hot" : "glyph"}>{glyph}</span>}
                </span>
              );
            })}
          </span>
          {wi < groups.length - 1 ? " " : ""}
          </Fragment>
        ))}
      </span>
    </span>
  );
}

import { useEffect, useState } from "react";
import { useReducedMotion } from "../lib/hooks.js";

const GLYPHS = "{}()<>/\\=+*;:#_[]&%";
const rand = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];

// Every character resolves from left to right. Until its turn, a few characters
// ahead of the cursor flicker through code-like glyphs. The final text is always
// rendered (hidden) so the layout never shifts, and screen readers get the real text.
export default function ScrambleText({ text, delay = 0, perChar = 55, window: win = 3 }) {
  const reduced = useReducedMotion();
  const chars = Array.from(text);
  const [state, setState] = useState(() => ({ done: reduced ? chars.length : 0, glyphs: {} }));

  useEffect(() => {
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
      else setState({ done: chars.length, glyphs: {} });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, delay, perChar, win, reduced]);

  return (
    <span className="scramble">
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {chars.map((c, i) => {
          if (c === " ") return " ";
          const resolved = i < state.done;
          const glyph = !resolved ? state.glyphs[i] : null;
          return (
            <span className="slot" key={i}>
              <span className={resolved ? "ghost on" : "ghost"}>{c}</span>
              {glyph && <span className="glyph">{glyph}</span>}
            </span>
          );
        })}
      </span>
    </span>
  );
}

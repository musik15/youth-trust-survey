import { describe, expect, it } from "vitest";
import { wrap } from "./svgText.js";

const w = (s) => s.length;
describe("wrap", () => {
  it("breaks between words", () => expect(wrap("one two three", 7, w)).toEqual(["one two", "three"]));
  it("cuts a word that is too long", () => expect(wrap("a abcdefgh b", 5, w)).toEqual(["a", "abcde", "fgh b"]));
  it("handles empty text", () => expect(wrap("", 5, w)).toEqual([""]));
});

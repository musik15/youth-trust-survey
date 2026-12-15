import { describe, expect, it } from "vitest";
import { checkComment } from "./commentFilter.js";

const ok = [
  "Власть не будет слушать молодёжь, пока мы молчим",
  "Люди требуют перемен и честных выборов",
  "I wish it would change, those who recognize the issue stay quiet",
  "It takes a bit chaotic process to get any answer",
  "Больше прозрачности и обратная связь от чиновников",
  "Небанковский сектор тоже должен отчитываться перед людьми",
  "Жастардың пікірі ескерілуі тиіс, ұлттық қорғаныс үшін",
  "Билікке сенімді арттыру үшін ашықтық көбірек болуы керек",
];

const rejected = [
  "this is fucking stupid survey",
  "this is f u c k i n g stupid survey",
  "this is sh1t and you know it",
  "какой-то пиздец, а не опрос",
  "ваш опрос полная хуйня",
  "вы все суки и мудаки",
  "asdfghjkl qwrtpsdf zxcvbnm lkjhg",
  "visit www.spam.com for money now",
  "ok",
];

describe("checkComment", () => {
  it("returns error codes that exist in every language", () => {
    expect(checkComment("ok")).toBe("short");
    expect(checkComment("visit www.spam.com for money now")).toBe("link");
    expect(checkComment("this is fucking stupid survey")).toBe("offensive");
  });
  it("allows an empty comment", () => {
    expect(checkComment("")).toBeNull();
    expect(checkComment("   ")).toBeNull();
  });
  it.each(ok)("accepts: %s", (t) => expect(checkComment(t)).toBeNull());
  it.each(rejected)("rejects: %s", (t) => expect(checkComment(t)).not.toBeNull());
});

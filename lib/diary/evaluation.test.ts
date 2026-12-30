import { describe, expect, it } from "vitest";
import { hasRecord, scoreLabel } from "./evaluation";

describe("hasRecord", () => {
  it.each([
    ["値が無い", null, false],
    ["空のメモ", "<p></p>", false],
    ["空の一覧", [], false],
    ["答えていない習慣", {}, false],
    ["チェックを外した習慣", { run: false }, false],
    ["メモ", "<p>書いた</p>", true],
    ["OK だけの習慣", { a: { name: "走る", kept: true, trigger: "" } }, true],
    ["チェックした習慣", { run: true }, true],
  ])("%s → %s", (_, value, expected) => {
    expect(hasRecord([null, value])).toBe(expected);
  });
});

it("点に名前を付ける", () => {
  expect([1, 2, 3, 4, 5].map(scoreLabel)).toEqual(["流された", "甘い", "及第", "良い", "最高傑作"]);
});

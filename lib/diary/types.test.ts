// @vitest-environment node
import { describe, expect, it } from "vitest";
import { emptyValueFor, normalizeValue, previewFromValues, valueToPlainText } from "./types";

describe("emptyValueFor", () => {
  it.each([
    { type: "RICH_TEXT", expected: "" },
    { type: "CHECKBOX_LIST", expected: [] },
    { type: "HABIT", expected: {} },
    { type: "FIXED_MESSAGE", expected: null },
  ] as const)("$type の空の値は $expected", ({ type, expected }) => {
    expect(emptyValueFor(type, {})).toEqual(expected);
  });

  it("ラベル付きはラベルごとに空文字を持つ", () => {
    expect(emptyValueFor("LABELED_TEXT", { groups: ["Good", "Bad"] })).toEqual({
      Good: "",
      Bad: "",
    });
  });
});

describe("normalizeValue", () => {
  describe("RICH_TEXT", () => {
    it("HTML 文字列はそのまま返す", () => {
      expect(normalizeValue("RICH_TEXT", "<p>本文</p>", {})).toBe("<p>本文</p>");
    });

    it("旧形式（文字列配列）は空要素を除いて箇条書き HTML にする", () => {
      expect(normalizeValue("RICH_TEXT", ["走る", " ", "読む"], {})).toBe(
        "<ul><li><p>走る</p></li><li><p>読む</p></li></ul>",
      );
    });

    it("旧形式の文字列は HTML エスケープする", () => {
      expect(normalizeValue("RICH_TEXT", ["a<b> & c"], {})).toBe(
        "<ul><li><p>a&lt;b&gt; &amp; c</p></li></ul>",
      );
    });

    it("旧形式が全部空なら空文字", () => {
      expect(normalizeValue("RICH_TEXT", ["", "  "], {})).toBe("");
    });

    it("想定外の値は空文字", () => {
      expect(normalizeValue("RICH_TEXT", 123, {})).toBe("");
    });
  });

  describe("LABELED_TEXT", () => {
    const config = { groups: ["Good", "Bad"] };

    it("設定のラベルごとに値を取り出し、無いラベルは空文字にする", () => {
      expect(normalizeValue("LABELED_TEXT", { Good: "<p>早起き</p>" }, config)).toEqual({
        Good: "<p>早起き</p>",
        Bad: "",
      });
    });

    it("旧形式（ラベル → 配列）は箇条書き HTML にする", () => {
      expect(normalizeValue("LABELED_TEXT", { Good: ["早起き"] }, config)).toEqual({
        Good: "<ul><li><p>早起き</p></li></ul>",
        Bad: "",
      });
    });

    it("設定に無いラベルの値は捨てる", () => {
      expect(normalizeValue("LABELED_TEXT", { Old: "<p>x</p>" }, config)).toEqual({
        Good: "",
        Bad: "",
      });
    });
  });

  describe("CHECKBOX_LIST", () => {
    it("壊れた要素を除き、text と checked を補正する", () => {
      expect(
        normalizeValue(
          "CHECKBOX_LIST",
          [{ text: "買い物", checked: true }, null, "x", { text: 1, checked: "yes" }],
          {},
        ),
      ).toEqual([
        { text: "買い物", checked: true },
        { text: "", checked: false },
      ]);
    });

    it("配列でなければ空配列", () => {
      expect(normalizeValue("CHECKBOX_LIST", { text: "x" }, {})).toEqual([]);
    });
  });

  describe("HABIT", () => {
    it("true の習慣だけを残す", () => {
      expect(normalizeValue("HABIT", { a: true, b: false, c: "true" }, { habits: [] })).toEqual({
        a: true,
      });
    });

    it("配列は空のオブジェクトにする", () => {
      expect(normalizeValue("HABIT", [true], { habits: [] })).toEqual({});
    });
  });

  it("SHINGITAI は欠けた所や不正な値を空で補い、心・技・体を必ず揃える", () => {
    const empty = { todos: [], reflection: "" };
    expect(emptyValueFor("SHINGITAI", {})).toEqual({ mind: empty, skill: empty, body: empty });
    expect(
      normalizeValue(
        "SHINGITAI",
        { skill: { todos: [{ text: "走る" }, null], reflection: 1 }, body: "x" },
        {},
      ),
    ).toEqual({
      mind: empty,
      skill: { todos: [{ text: "走る", checked: false }], reflection: "" },
      body: empty,
    });
  });

  it("ABSTAIN は答えのあるものだけを残す", () => {
    expect(emptyValueFor("ABSTAIN", {})).toEqual({});
    expect(
      normalizeValue(
        "ABSTAIN",
        { a: { name: "SNS", kept: false }, b: { name: "酒" }, c: null, d: { kind: "do", name: "走る", kept: true, note: "軽かった" } },
        {},
      ),
    ).toEqual({
      a: { kind: "dont", name: "SNS", kept: false, trigger: "" },
      d: { kind: "do", name: "走る", kept: true, trigger: "", note: "軽かった" },
    });
  });

  it("FIXED_MESSAGE は値を持たない", () => {
    expect(normalizeValue("FIXED_MESSAGE", "x", {})).toBeNull();
  });
});

describe("valueToPlainText", () => {
  it("HTML のタグを除き、空白をまとめる", () => {
    expect(valueToPlainText("<p>今日は</p>\n<ul><li>走った</li></ul>")).toBe("今日は 走った");
  });

  it("実体参照を元の文字に戻す", () => {
    expect(valueToPlainText("<p>a&nbsp;&amp;&nbsp;b &lt;c&gt;</p>")).toBe("a & b <c>");
  });

  it("ラベル付きは全ラベルの本文を連結する", () => {
    expect(valueToPlainText({ Good: "<p>早起き</p>", Bad: "<p>夜更かし</p>" })).toBe(
      "早起き 夜更かし",
    );
  });

  it("チェックリストは空でない項目のテキストを連結する", () => {
    expect(
      valueToPlainText([
        { text: "買い物", checked: true },
        { text: " ", checked: false },
        { text: "掃除", checked: false },
      ]),
    ).toBe("買い物 掃除");
  });

  it("心技体は、やることと振り返りの文章を連結する", () => {
    const empty = { todos: [], reflection: "" };
    expect(
      valueToPlainText({
        mind: { todos: [], reflection: "<p>動じなかった</p>" },
        skill: empty,
        body: { todos: [{ text: "走る", checked: true }], reflection: "<p>踏ん張れた</p>" },
      }),
    ).toBe("動じなかった 走る 踏ん張れた");
    expect(valueToPlainText({ mind: empty, skill: empty, body: empty })).toBe("");
  });

  it("習慣は、破ったものと、メモのあるものだけを出す", () => {
    expect(
      valueToPlainText({
        a: { name: "SNS", kept: false, trigger: "寝る前に暇だった" },
        b: { name: "間食", kept: true, trigger: "" },
      }),
    ).toBe("NG: SNS 寝る前に暇だった");
    expect(
      valueToPlainText({ b: { name: "間食", kept: true, trigger: "", note: "水を飲んだ" } }),
    ).toBe("OK: 間食 水を飲んだ");
  });

  it("習慣の値はテキストにしない", () => {
    expect(valueToPlainText({ habit1: true, habit2: false })).toBe("");
  });
});

describe("previewFromValues", () => {
  it("最初の空でない値のテキストを返す", () => {
    expect(
      previewFromValues([{ value: "<p></p>" }, { value: { h: true } }, { value: "<p>本文</p>" }]),
    ).toBe("本文");
  });

  it("全部空なら空文字", () => {
    expect(previewFromValues([{ value: "" }])).toBe("");
  });
});

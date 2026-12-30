import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { RatingTrend } from "./RatingTrend";

const bars = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>("[title]"));

describe("RatingTrend", () => {
  it("日ごとに棒と日付を出す", () => {
    const { container } = render(
      <RatingTrend
        cells={[
          { key: "2026-09-20", rating: 4 },
          { key: "2026-09-21", rating: null },
        ]}
      />,
    );

    expect(bars(container).map((b) => b.title)).toEqual(["2026-09-20: 4", "2026-09-21"]);
    expect(container).toHaveTextContent("2021");
  });

  it("評価が高いほど棒を高くし、未評価は最も低くする", () => {
    const { container } = render(
      <RatingTrend cells={[null, 1, 2, 3, 4, 5].map((rating, i) => ({ key: `2026-09-2${i}`, rating }))} />,
    );

    const heights = ["h-1", "h-2", "h-4", "h-6", "h-9", "h-12"];
    bars(container).forEach((bar, i) => expect(bar).toHaveClass(heights[i]));
  });
});

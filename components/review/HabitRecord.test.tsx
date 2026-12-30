import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { answerHabitCheck } = vi.hoisted(() => ({ answerHabitCheck: vi.fn() }));
vi.mock("@/lib/settings/actions", () => ({ answerHabitCheck }));

import { HabitRecord } from "./HabitRecord";

const item = {
  id: "run",
  name: "走る",
  cue: "起きたら",
  since: "2027-01-01",
  addedOn: "2027-01-01",
};
const answers = { "2027-01-01": { kept: true }, "2027-01-02": { kept: false } };

beforeEach(() => {
  vi.clearAllMocks();
  answerHabitCheck.mockResolvedValue({ ok: true });
});

describe("HabitRecord", () => {
  it("1 日 1 マスで、OK・NG・未回答を区別して出す", () => {
    render(<HabitRecord item={item} answers={answers} count={1} streak={0} today="2027-01-03" />);

    expect(screen.getAllByTitle(/2027/).map((el) => el.title)).toEqual([
      "2027/01/01 OK",
      "2027/01/02 NG",
      "2027/01/03 未回答",
    ]);
    expect(screen.getByRole("listitem")).toHaveTextContent("1日目(連続0日)");
  });

  it("登録前から続けている日も、区別してマスに出す", () => {
    const early = { ...item, since: "2026-12-30" };
    render(<HabitRecord item={early} answers={answers} count={3} streak={0} today="2027-01-01" />);

    expect(screen.getAllByTitle(/202/).map((el) => el.title)).toEqual([
      "2026/12/30 登録前",
      "2026/12/31 登録前",
      "2027/01/01 OK",
    ]);
  });

  it("身についた習慣は、その日までの記録を残し、改めて取り組める", async () => {
    render(
      <HabitRecord
        item={{ ...item, formedOn: "2027-01-02" }}
        answers={answers}
        count={66}
        streak={0}
        today="2027-06-01"
        canRestart
      />,
    );

    expect(screen.getAllByTitle(/2027/)).toHaveLength(2);
    expect(screen.getByText("2027/01/01 から・2027/01/02 に身についた")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "もう一度取り組む" }));
    expect(answerHabitCheck).toHaveBeenCalledWith("run", "again");
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const { path } = vi.hoisted(() => ({ path: { current: "/" } }));
vi.mock("next/navigation", () => ({ usePathname: () => path.current }));

import { DailyMessage } from "./DailyMessage";

const open = (pathname = "/") => {
  path.current = pathname;
  window.history.replaceState(null, "", pathname);
  return render(<DailyMessage />);
};
const message = () => screen.getByText(/Make each day/).parentElement!;
// jsdom には AnimationEvent が無く、React は接頭辞つきの名前で待ち受ける。
const endAnimation = (el: Element) => {
  for (const name of ["animationend", "webkitAnimationEnd"]) {
    fireEvent(el, new Event(name, { bubbles: true }));
  }
};
const jst = (time: string) => vi.setSystemTime(new Date(`${time}:00+09:00`));

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  jst("2027-01-01T07:00");
});
afterEach(() => vi.useRealTimers());

describe("DailyMessage", () => {
  it("その日最初に開いたときだけ出す", () => {
    const first = open();
    expect(message()).toHaveAttribute("data-show");
    first.unmount();

    jst("2027-01-01T22:00");
    open();
    expect(message()).not.toHaveAttribute("data-show");
  });

  it("朝 4 時までは前の日として扱う", () => {
    open().unmount();

    jst("2027-01-02T03:59");
    const night = open();
    expect(message()).not.toHaveAttribute("data-show");
    night.unmount();

    jst("2027-01-02T04:00");
    open();
    expect(message()).toHaveAttribute("data-show");
  });

  it("開いたままのアプリに翌日戻ってきたときも出す", () => {
    open();
    fireEvent.click(message());
    fireEvent(document, new Event("visibilitychange"));
    expect(message()).not.toHaveAttribute("data-show");

    jst("2027-01-02T07:00");
    fireEvent(document, new Event("visibilitychange"));
    expect(message()).toHaveAttribute("data-show");
  });

  it("押すか、最後まで表示し終えたら消える", () => {
    open();
    endAnimation(screen.getByText(/Make each day/));
    expect(message()).toHaveAttribute("data-show");
    endAnimation(message());
    expect(message()).not.toHaveAttribute("data-show");
  });

  it.each(["/login", "/reflection"])("%s では出さず、次に開いた画面で出す", (pathname) => {
    const { rerender } = open(pathname);
    expect(message()).not.toHaveAttribute("data-show");

    path.current = "/";
    window.history.replaceState(null, "", "/");
    rerender(<DailyMessage />);
    expect(message()).toHaveAttribute("data-show");
  });
});

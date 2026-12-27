import { beforeEach, describe, expect, it, vi } from "vitest";
import { createEvent, fireEvent, render, screen, within } from "@testing-library/react";

const { pathname } = vi.hoisted(() => ({ pathname: { current: "/" } }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

import { AppNav } from "./AppNav";

/** サイドメニューで現在のページとして示されているメニュー名。 */
const activeLabels = () =>
  within(screen.getByRole("complementary"))
    .getAllByRole("link")
    .filter((a) => a.getAttribute("aria-current") === "page")
    .map((a) => a.textContent);

beforeEach(() => {
  pathname.current = "/";
});

describe("AppNav", () => {
  it("全メニューをサイドメニューとタブバーの両方に表示する", () => {
    render(<AppNav />);

    for (const [label, href] of [
      ["Home", "/"],
      ["Review", "/review"],
      ["Idea", "/idea"],
      ["Search", "/search"],
      ["Settings", "/settings"],
    ]) {
      const links = screen.getAllByRole("link", { name: label });
      expect(links).toHaveLength(2);
      expect(links[0]).toHaveAttribute("href", href);
    }
  });

  it.each([
    { path: "/", active: "Home" },
    { path: "/review", active: "Review" },
    { path: "/idea/abc", active: "Idea" },
    { path: "/settings/diary", active: "Settings" },
  ])("$path では $active を強調する", ({ path, active }) => {
    pathname.current = path;
    render(<AppNav />);

    expect(activeLabels()).toEqual([active]);
  });

  it("Home は / 以外では強調しない", () => {
    pathname.current = "/search";
    render(<AppNav />);

    expect(activeLabels()).toEqual(["Search"]);
  });

  it("ログイン画面では表示しない", () => {
    pathname.current = "/login";
    render(<AppNav />);

    expect(screen.queryAllByRole("link")).toEqual([]);
  });

  it("Home 表示中に Home を押すと、通信せず今日の日付（/）に戻す", () => {
    window.history.replaceState(null, "", "/?d=2026-09-20");
    render(<AppNav />);
    const home = screen.getAllByRole("link", { name: "Home" })[0];
    const click = createEvent.click(home);

    fireEvent(home, click);

    expect(click.defaultPrevented).toBe(true);
    expect(window.location.search).toBe("");
  });
});

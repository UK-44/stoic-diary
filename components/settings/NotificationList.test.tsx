import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { actions } = vi.hoisted(() => ({
  actions: {
    createNotification: vi.fn(),
    updateNotification: vi.fn(),
    deleteNotification: vi.fn(),
  },
}));
vi.mock("@/lib/notification/actions", () => actions);

import { NotificationList } from "./NotificationList";

const row = { id: "n1", kind: "MESSAGE" as const, message: "日記を書こう", time: "22:00", enabled: true };
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.clearAllMocks();
  Object.values(actions).forEach((a) => a.mockResolvedValue({ ok: true }));
});
afterEach(() => vi.unstubAllGlobals());

describe("NotificationList", () => {
  it("文言と時刻を指定して追加し、保存できたらフォームを閉じる", async () => {
    render(<NotificationList notifications={[]} />);

    await userEvent.click(button("＋ 通知を追加"));
    await userEvent.type(screen.getByLabelText("文言"), "早く寝る");
    fireEvent.change(screen.getByLabelText("時刻"), { target: { value: "23:15" } });
    await userEvent.click(button("保存"));

    expect(actions.createNotification).toHaveBeenCalledWith({
      message: "早く寝る",
      time: "23:15",
      enabled: true,
    });
    await waitFor(() => expect(screen.queryByLabelText("文言")).not.toBeInTheDocument());
  });

  it("保存に失敗したらエラーを出し、入力を残す", async () => {
    actions.createNotification.mockResolvedValue({ ok: false, error: "保存できません" });
    render(<NotificationList notifications={[]} />);

    await userEvent.click(button("＋ 通知を追加"));
    await userEvent.type(screen.getByLabelText("文言"), "早く寝る");
    await userEvent.click(button("保存"));

    expect(await screen.findByText("保存できません")).toBeInTheDocument();
    expect(screen.getByLabelText("文言")).toHaveValue("早く寝る");
  });

  it("未記入の知らせは、時刻とオン・オフだけを変えられる", async () => {
    render(<NotificationList notifications={[{ ...row, kind: "MISSED_DAY", message: "未記入を知らせる" }]} />);

    await userEvent.click(button("22:00 の通知を編集"));

    expect(screen.getByLabelText("時刻")).toBeInTheDocument();
    expect(screen.getByText("未記入を知らせる")).toBeInTheDocument();
    expect(screen.queryByLabelText("文言")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "削除" })).not.toBeInTheDocument();
  });

  it("行を押すと編集できる（オフの通知はオフのまま）", async () => {
    render(<NotificationList notifications={[{ ...row, enabled: false }]} />);

    await userEvent.click(button("22:00 の通知を編集"));
    fireEvent.change(screen.getByLabelText("時刻"), { target: { value: "21:30" } });
    await userEvent.click(button("保存"));

    expect(actions.updateNotification).toHaveBeenCalledWith("n1", {
      message: "日記を書こう",
      time: "21:30",
      enabled: false,
    });
  });

  it("スイッチでオン・オフを切り替える", async () => {
    render(<NotificationList notifications={[row]} />);

    await userEvent.click(screen.getByRole("switch", { name: "22:00 の通知" }));

    expect(actions.updateNotification).toHaveBeenCalledWith("n1", {
      message: "日記を書こう",
      time: "22:00",
      enabled: false,
    });
  });

  it("確認してから削除する", async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    render(<NotificationList notifications={[row]} />);
    await userEvent.click(button("22:00 の通知を編集"));

    await userEvent.click(button("削除"));
    expect(actions.deleteNotification).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    await userEvent.click(button("削除"));
    expect(actions.deleteNotification).toHaveBeenCalledWith("n1");
  });
});

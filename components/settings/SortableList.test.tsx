import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { dropIndex, SortableList } from "./SortableList";

const rows = [0, 1, 2].map((i) => ({ top: i * 108, height: 100 }));

describe("dropIndex", () => {
  it("隣の行の中央を越えたら、その位置に入る", () => {
    expect(dropIndex(rows, 0, 50)).toBe(0);
    expect(dropIndex(rows, 0, 60)).toBe(1);
    expect(dropIndex(rows, 0, 216)).toBe(2);
    expect(dropIndex(rows, 2, -50)).toBe(2);
    expect(dropIndex(rows, 2, -60)).toBe(1);
    expect(dropIndex(rows, 2, -216)).toBe(0);
  });
});

describe("SortableList", () => {
  const onMove = vi.fn();
  beforeEach(() => {
    onMove.mockClear();
    HTMLElement.prototype.setPointerCapture = vi.fn();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const i = Array.from(this.parentElement!.children).indexOf(this);
      return { top: i * 108, height: 100 } as DOMRect;
    });
    render(
      <SortableList
        items={["a", "b", "c"].map((id) => ({ id }))}
        handleLabel="並べ替え"
        onMove={onMove}
      >
        {(item, handle) => (
          <>
            {item.id}
            {handle}
          </>
        )}
      </SortableList>,
    );
  });
  const press = () => {
    const handle = screen.getAllByRole("button", { name: "並べ替え" })[0];
    fireEvent.pointerDown(handle, { button: 0, clientY: 300 });
    return handle;
  };

  it("離したときに、動かした先を知らせる", () => {
    const handle = press();
    fireEvent.pointerMove(handle, { clientY: 370 });
    expect(onMove).not.toHaveBeenCalled();
    fireEvent.pointerUp(handle);

    expect(onMove).toHaveBeenCalledExactlyOnceWith(0, 1);
  });

  it("動かしていないとき・中断したときは、順番を変えない", () => {
    fireEvent.pointerUp(press());
    const handle = press();
    fireEvent.pointerMove(handle, { clientY: 500 });
    fireEvent.pointerCancel(handle);

    expect(onMove).not.toHaveBeenCalled();
  });
});

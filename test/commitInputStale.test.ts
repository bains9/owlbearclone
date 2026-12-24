// @vitest-environment happy-dom
// A box that reports its value when you leave it (an initiative number, a token's name, a grid
// size...) kept showing the old value if someone else changed it while the box had the focus and
// nothing was typed: and the next time it was clicked into and left, again with nothing typed, it
// wrote that old value over the new one. A GM clicking through the initiative list could undo a
// player's roll that way (23 December 2026). Left untouched, a box now takes the value as it is.
import { h, render, type FunctionComponent } from "preact";
import { act } from "preact/test-utils";
import { describe, expect, it } from "vitest";

// (A page's .tsx isn't in the tests' own type check: read in as the other pages' tests do.)
const ui = <T>(file: string) => import(/* @vite-ignore */ `../src/client/ui/${file}`) as Promise<T>;
const { CommitInput } = await ui<{ CommitInput: FunctionComponent<{ value: string; onCommit: (v: string) => void }> }>("common");

function mount(first: string) {
  const host = document.createElement("div");
  document.body.append(host);
  const commits: string[] = [];
  const show = (value: string) => act(() => render(h(CommitInput, { value, onCommit: (v: string) => commits.push(v) }), host));
  return { host, commits, show, first };
}
const fire = (el: Element, type: string) => act(() => void el.dispatchEvent(new Event(type)));

describe("a box that reports when you leave it", () => {
  it("shows a value changed while it had the focus, once it's left untouched", async () => {
    const box = mount("12");
    await box.show("12");
    const input = box.host.querySelector("input")!;
    await fire(input, "focus");
    // A player's roll changes it to 17 while the GM's cursor sits in the box.
    await box.show("17");
    await fire(input, "blur");
    expect(input.value).toBe("17");
    expect(box.commits).toEqual([]);
  });

  it("doesn't write the old value back on the next visit", async () => {
    const box = mount("12");
    await box.show("12");
    const input = box.host.querySelector("input")!;
    await fire(input, "focus");
    await box.show("17");
    await fire(input, "blur");
    await fire(input, "focus");
    await fire(input, "blur");
    expect(box.commits).toEqual([]);
    expect(input.value).toBe("17");
  });

  it("still reports what was typed, to what it was typed for", async () => {
    const box = mount("12");
    await box.show("12");
    const input = box.host.querySelector("input")!;
    await fire(input, "focus");
    await act(() => {
      input.value = "15";
      input.dispatchEvent(new Event("input"));
    });
    await fire(input, "blur");
    expect(box.commits).toEqual(["15"]);
  });

  it("still reports what was typed when someone else changed it meanwhile (the typing wins, as before)", async () => {
    const box = mount("12");
    await box.show("12");
    const input = box.host.querySelector("input")!;
    await fire(input, "focus");
    await act(() => {
      input.value = "15";
      input.dispatchEvent(new Event("input"));
    });
    await box.show("17");
    await fire(input, "blur");
    expect(box.commits).toEqual(["15"]);
  });
});

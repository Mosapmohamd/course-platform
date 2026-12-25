import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLivePoller } from "../../lib/live-poller";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(initial: string | null = "a") {
  const state = { rendered: initial, current: initial as string | null, visible: true, calls: 0, fail: false };
  let release: (() => void) | null = null;
  let hold = false;
  const onChange = vi.fn();
  const poller = createLivePoller({
    fetchHash: async () => {
      state.calls += 1;
      if (hold) await new Promise<void>((resolve) => (release = resolve));
      if (state.fail) throw new Error("offline");
      return state.current;
    },
    renderedHash: () => state.rendered,
    onChange,
    isVisible: () => state.visible,
  });
  return {
    state,
    poller,
    onChange,
    hold: () => (hold = true),
    release: async () => {
      hold = false;
      release?.();
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("createLivePoller", () => {
  it("asks at once and then every 10 seconds", async () => {
    const t = setup();
    t.poller.start();
    await wait(0);
    expect(t.state.calls).toBe(1);
    await wait(9_999);
    expect(t.state.calls).toBe(1);
    await wait(1);
    expect(t.state.calls).toBe(2);
    expect(t.onChange).not.toHaveBeenCalled();
  });

  it("reports a change made between the page load and the first request", async () => {
    const t = setup("a");
    t.state.current = "b";
    t.poller.start();
    await wait(0);
    expect(t.onChange).toHaveBeenCalledTimes(1);
  });

  it("keeps reporting until the page shows the new version", async () => {
    const t = setup();
    t.poller.start();
    t.state.current = "b";
    await wait(10_000);
    await wait(10_000);
    const before = t.onChange.mock.calls.length;
    expect(before).toBeGreaterThanOrEqual(2);
    t.state.rendered = "b";
    await wait(20_000);
    expect(t.onChange.mock.calls.length).toBe(before);
  });

  it("reports once when the page rendered without a hash", async () => {
    const t = setup(null);
    t.state.current = "a";
    t.poller.start();
    await wait(30_000);
    expect(t.onChange).toHaveBeenCalledTimes(1);
  });

  it("never runs two requests at the same time", async () => {
    const t = setup();
    t.hold();
    t.poller.start();
    await wait(30_000);
    t.poller.wake();
    await wait(0);
    expect(t.state.calls).toBe(1);
    await t.release();
    await wait(10_000);
    expect(t.state.calls).toBe(2);
  });

  it("asks nothing while the tab is hidden and at once when it returns", async () => {
    const t = setup();
    t.state.visible = false;
    t.poller.start();
    await wait(30_000);
    expect(t.state.calls).toBe(0);
    t.state.visible = true;
    t.poller.wake();
    await wait(0);
    expect(t.state.calls).toBe(1);
  });

  it("ignores a failed request and tries again later", async () => {
    const t = setup();
    t.state.fail = true;
    t.poller.start();
    await wait(0);
    t.state.fail = false;
    t.state.current = "b";
    await wait(10_000);
    expect(t.onChange).toHaveBeenCalledTimes(1);
  });

  it("stops, and ignores a request that was still on its way", async () => {
    const t = setup();
    t.hold();
    t.poller.start();
    t.poller.stop();
    t.state.current = "b";
    await t.release();
    await wait(60_000);
    expect(t.onChange).not.toHaveBeenCalled();
    expect(t.state.calls).toBe(1);
  });
});

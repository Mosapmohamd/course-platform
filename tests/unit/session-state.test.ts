import { describe, expect, it } from "vitest";
import { defaultOpenLesson, lessonState, sessionState } from "../../lib/session-state";

const NOW = Date.parse("2026-12-27T18:00:00Z");
const HOUR = 3_600_000;
const session = (lessonId: string, startsIn: number, endsIn: number, id = `s-${lessonId}-${startsIn}`) => ({
  id,
  lessonId,
  startsAt: new Date(NOW + startsIn).toISOString(),
  endsAt: new Date(NOW + endsIn).toISOString(),
});

describe("sessionState", () => {
  it("is upcoming until the exact start", () => {
    expect(sessionState(session("a", 1, HOUR), NOW)).toBe("upcoming");
  });
  it("is running at the exact start", () => {
    expect(sessionState(session("a", 0, HOUR), NOW)).toBe("running");
  });
  it("is finished at the exact end", () => {
    expect(sessionState(session("a", -HOUR, 0), NOW)).toBe("finished");
    expect(sessionState(session("a", -HOUR, 1), NOW)).toBe("running");
  });
});

describe("lessonState", () => {
  it("is unscheduled with no session", () => {
    expect(lessonState([], NOW)).toEqual({ kind: "unscheduled", session: null });
  });
  it("takes the running session before a coming one", () => {
    const running = session("a", -HOUR, HOUR);
    expect(lessonState([session("a", HOUR, 2 * HOUR), running], NOW)).toEqual({ kind: "running", session: running });
  });
  it("takes the nearest coming session before a finished one", () => {
    const near = session("a", HOUR, 2 * HOUR);
    const list = [session("a", -3 * HOUR, -2 * HOUR), session("a", 5 * HOUR, 6 * HOUR), near];
    expect(lessonState(list, NOW)).toEqual({ kind: "upcoming", session: near });
  });
  it("takes the last finished session when all are over", () => {
    const last = session("a", -3 * HOUR, -2 * HOUR);
    expect(lessonState([session("a", -30 * HOUR, -29 * HOUR), last], NOW)).toEqual({ kind: "finished", session: last });
  });
});

describe("defaultOpenLesson", () => {
  it("opens the running lesson", () => {
    expect(defaultOpenLesson([session("a", HOUR, 2 * HOUR), session("b", -HOUR, HOUR)], NOW)).toBe("b");
  });
  it("opens the next lesson when nothing runs", () => {
    const list = [session("a", -3 * HOUR, -2 * HOUR), session("b", 9 * HOUR, 10 * HOUR), session("c", HOUR, 2 * HOUR)];
    expect(defaultOpenLesson(list, NOW)).toBe("c");
  });
  it("opens none when everything is over or unscheduled", () => {
    expect(defaultOpenLesson([session("a", -3 * HOUR, -2 * HOUR)], NOW)).toBeNull();
    expect(defaultOpenLesson([], NOW)).toBeNull();
  });
});

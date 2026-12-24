// Players were sent Fantasy Calendar's own copy of the calendar along with Table's: the raw data
// it was brought in from, kept so a sync can send it back. That copy has the names of categories
// and moons the GM marked hidden there, which Table's own lists leave out for players (23
// December 2026). Players' pages never read it; they're no longer sent it.
import { describe, expect, it } from "vitest";
import { forPlayers, fromFantasyCalendar } from "../src/shared/calendar";

const FC = {
  name: "The Realm",
  static_data: {
    year_data: { timespans: [{ name: "Firstmonth", length: 30, type: "month", interval: 1 }], global_week: ["Oneday"] },
    moons: [{ name: "The Hidden Moon", cycle: 30, shift: 0, granularity: 8, hidden: true }],
  },
  dynamic_data: { epoch: 0 },
  events: [],
  event_categories: [{ id: 3, name: "The villain's plans", event_settings: { hide: true } }],
};

describe("the calendar players are sent", () => {
  it("has none of Fantasy Calendar's own data, nor where it was brought in from", () => {
    const { calendar } = fromFantasyCalendar(FC, null, "a".repeat(32));
    // The GM's has it (a sync sends it back).
    expect(JSON.stringify(calendar)).toContain("The villain's plans");
    const sent = forPlayers(calendar);
    const text = JSON.stringify(sent);
    expect(text).not.toContain("The villain's plans");
    expect(text).not.toContain("The Hidden Moon");
    expect(sent).not.toHaveProperty("fcStatic");
    expect(sent).not.toHaveProperty("fcDynamic");
    expect(sent).not.toHaveProperty("fcCategories");
    expect(sent).not.toHaveProperty("source");
  });

  it("is otherwise the calendar: its months, its day, its weather, what isn't the GM's alone", () => {
    const { calendar } = fromFantasyCalendar(FC, null, "a".repeat(32));
    const sent = forPlayers(calendar);
    const { fcStatic, fcDynamic, fcCategories, source, events, categories, ...rest } = calendar;
    void fcStatic, void fcDynamic, void fcCategories, void source;
    expect(sent).toEqual({ ...rest, events: events.filter((e) => !e.gmOnly), categories: categories.filter((c) => !c.gmOnly) });
  });
});

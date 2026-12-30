import { describe, expect, it } from "vitest";
import { buildContext, findRelated, foldStats, searchEmails } from "../src/emails";
import { NOW, findBySubject, seededStores } from "./helpers";

describe("buildContext (deterministic date maths)", () => {
  it("marks past dates as past and computes daysUntil in code", async () => {
    const s = await seededStores();
    const ctx: any = buildContext(await findBySubject(s, "schedule and venue"), NOW);
    expect(ctx.analyzed).toBe(true);
    expect(ctx.dates.length).toBeGreaterThan(0);
    expect(ctx.dates.every((d: any) => d.isPast && d.daysUntil < 0)).toBe(true);
    expect(ctx.allDatesPast).toBe(true);
    expect(ctx.hasUpcomingDate).toBe(false);
  });

  it("finds the next upcoming date", async () => {
    const s = await seededStores();
    const ctx: any = buildContext(await findBySubject(s, "Early-bird registration open"), NOW);
    expect(ctx.hasUpcomingDate).toBe(true);
    expect(ctx.nextUpcomingDate.daysUntil).toBe(5); // sample data: early-bird closes in 5 days
    expect(ctx.nextUpcomingDate.isPast).toBe(false);
  });

  it("treats a date that is today as upcoming, not past", async () => {
    const s = await seededStores();
    const e = await findBySubject(s, "Early-bird registration open");
    e.analysis!.dates = [{ label: "Due today", date: "2026-12-18", kind: "deadline" }];
    const ctx: any = buildContext(e, NOW);
    expect(ctx.dates[0].daysUntil).toBe(0);
    expect(ctx.dates[0].isPast).toBe(false);
  });

  it("reports age in days and handles unanalyzed emails", async () => {
    const s = await seededStores();
    const e = await findBySubject(s, "CloudScale Conf 2025");
    expect((buildContext(e, NOW) as any).ageInDays).toBe(400);
    const ctx: any = buildContext({ ...e, analysis: undefined }, NOW);
    expect(ctx.analyzed).toBe(false);
  });
});

describe("search and related emails", () => {
  it("finds emails by keyword, best match first", async () => {
    const s = await seededStores();
    const r = await searchEmails(s.emails, { query: "conference" });
    expect(r.length).toBeGreaterThanOrEqual(5);
    expect(r[0]!.analysis?.category).toBe("conference");
  });

  it("applies structured filters", async () => {
    const s = await seededStores();
    const news = await searchEmails(s.emails, { category: "newsletter" });
    expect(news.length).toBeGreaterThan(0);
    expect(news.every((e) => e.analysis?.category === "newsletter")).toBe(true);
    expect((await searchEmails(s.emails, { sender: "mehta" })).map((e) => e.fromName)).toEqual(["Prof. Mehta"]);
    expect(await searchEmails(s.emails, { query: "zzzzqqq" })).toEqual([]);
  });

  it("respects status and limit", async () => {
    const s = await seededStores();
    const first = (await searchEmails(s.emails, { query: "conference", limit: 2 }));
    expect(first).toHaveLength(2);
    await s.emails.setStatus(first[0]!.id, "ARCHIVED");
    const inbox = await searchEmails(s.emails, { query: "conference", status: "INBOX", limit: 25 });
    expect(inbox.find((e) => e.id === first[0]!.id)).toBeUndefined();
  });

  it("related emails explain why they are related (same thread first)", async () => {
    const s = await seededStores();
    const source = await findBySubject(s, "schedule and venue");
    const related = await findRelated(s.emails, source);
    expect(related.length).toBeGreaterThanOrEqual(3);
    expect(related[0]!.reasons).toContain("same thread");
    expect(related.some((r) => r.email.subject.includes("Receipt"))).toBe(true);
    expect(related.find((r) => r.email.id === source.id)).toBeUndefined();
  });
});

describe("foldStats", () => {
  it("sums grouped counts into the stats numbers", () => {
    const stats = foldStats([
      { status: "INBOX", category: "newsletter", n: 3 },
      { status: "ARCHIVED", category: "newsletter", n: 2 },
      { status: "INBOX", category: "unanalyzed", n: 4 },
    ]);
    expect(stats).toEqual({ total: 9, inbox: 7, archived: 2, unanalyzed: 4, byCategory: { newsletter: 5, unanalyzed: 4 } });
  });
});

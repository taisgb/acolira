import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { addDays, dateBRLabel, dateKeyInTimeZone, dayMonthLabel, daysEndingAt, localDayRange, weekdayShortLabel } from "../../src/lib/calendar-date";
import { buildTimeZoneOptions, createDeviceTimeZoneSync, filterTimeZones, shouldSyncDeviceTimeZone } from "../../src/lib/time-zone";
import { buildTrendDays, observedDays, trendAxisLabels } from "../../src/features/professional/dashboard/model/trend";
import { newRecordBody } from "../../src/features/patient/emotional-records/model/record-body";

it("web and mobile share identical copies of the pure date and time zone modules", () => {
  for (const file of ["calendar-date.ts", "time-zone.ts"]) {
    expect(readFileSync(`../mobile/src/lib/${file}`, "utf8")).toBe(readFileSync(`src/lib/${file}`, "utf8"));
  }
});

it("calendar arithmetic crosses month/year boundaries without time zones", () => {
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  expect(daysEndingAt("2026-01-02", 4)).toEqual(["2025-12-30", "2025-12-31", "2026-01-01", "2026-01-02"]);
});

it("labels from YYYY-MM-DD never shift the day", () => {
  expect(dayMonthLabel("2026-11-05")).toBe("5 nov");
  expect(weekdayShortLabel("2026-11-05")).toBe("qui");
  expect(dateBRLabel("2026-01-09")).toBe("09/01/2026");
});

it("the same instant is a different calendar day in Manaus, Lisbon and UTC", () => {
  const instant = new Date("2026-11-12T02:30:00Z");
  expect(dateKeyInTimeZone(instant, "America/Manaus")).toBe("2026-11-11");
  expect(dateKeyInTimeZone(instant, "Europe/Lisbon")).toBe("2026-11-12");
  expect(dateKeyInTimeZone(instant, "UTC")).toBe("2026-11-12");
});

it("local ranges are [from, to) ending today, with today as the device calendar day", () => {
  const range = localDayRange(30, new Date(2026, 2, 1, 12));
  expect(range).toEqual({ from: "2026-01-31", to: "2026-03-02" });
});

it("trend: previous API (observed days only) is filled in date sequence ending today in the psychologist time zone", () => {
  const now = new Date("2026-11-12T02:30:00Z");
  const days = buildTrendDays({ timeZone: "America/Manaus", daily: [{ date: "2026-11-09", recordCount: 2, meanIntensity: 3 }, { date: "2026-11-11", recordCount: 1, meanIntensity: 4 }] }, now);
  expect(days).toHaveLength(30);
  expect(days[29]!.date).toBe("2026-11-11");
  expect(days[0]!.date).toBe("2026-10-13");
  expect(days[28]).toMatchObject({ date: "2026-11-10", recordCount: 0, meanIntensity: null });
  expect(observedDays(days).map(day => day.date)).toEqual(["2026-11-09", "2026-11-11"]);
});

it("trend: complete series from the new API keeps the server dates as they are", () => {
  const daily = daysEndingAt("2026-11-11", 30).map(date => ({ date, recordCount: 0, meanIntensity: null }));
  const days = buildTrendDays({ timeZone: "America/Manaus", daily }, new Date("2026-11-12T20:00:00Z"));
  expect(days.map(day => day.date)).toEqual(daily.map(day => day.date));
  expect(observedDays(days)).toEqual([]);
  expect(trendAxisLabels(days).map(label => label.label)).toEqual(["13 out", "20 out", "27 out", "3 nov", "10 nov"]);
});

it("device time zone decision and synchronizer behave as specified", async () => {
  expect(shouldSyncDeviceTimeZone({ timeZone: "America/Recife", timeZoneSource: "MANUAL" }, "America/Manaus", null)).toBe(false);
  expect(shouldSyncDeviceTimeZone({ timeZone: "America/Recife", timeZoneSource: "DEVICE" }, "America/Manaus", null)).toBe(true);
  expect(shouldSyncDeviceTimeZone({ timeZone: "America/Manaus", timeZoneSource: "DEVICE" }, "America/Manaus", null)).toBe(false);
  expect(shouldSyncDeviceTimeZone({ timeZone: null }, "GMT", null)).toBe(false);
  expect(shouldSyncDeviceTimeZone({ timeZone: null }, "America/Manaus", "America/Manaus")).toBe(false);
  const put = async (timeZone: string) => ({ timeZone, source: "DEVICE" as const });
  const calls: string[] = [];
  const sync = createDeviceTimeZoneSync({ device: () => "America/Manaus", put: async value => { calls.push(value); return put(value); } });
  await sync.run("u", {});
  await sync.run("u", {});
  expect(calls).toEqual(["America/Manaus"]);
});

it("time zone list falls back to Brazil + UTC and is searchable", () => {
  const fallback = buildTimeZoneOptions(null);
  expect(fallback[0]!.label).toBe("Brasília (America/Sao_Paulo)");
  expect(fallback.some(option => option.id === "UTC")).toBe(true);
  expect(filterTimeZones(fallback, "noronha").map(option => option.id)).toEqual(["America/Noronha"]);
});

it("record creation captures the device time zone at authoring and omits it when unavailable", () => {
  const base = { emotionId: "e", intensity: 3 };
  const body = newRecordBody(base, { newId: () => "id", now: () => new Date("2026-11-12T01:00:00Z"), deviceTimeZone: () => "America/Manaus" });
  expect(body).toMatchObject({ clientGeneratedId: "id", occurredAt: "2026-11-12T01:00:00.000Z", timeZone: "America/Manaus" });
  const without = newRecordBody(base, { newId: () => "id", now: () => new Date(0), deviceTimeZone: () => null });
  expect("timeZone" in without).toBe(false);
});

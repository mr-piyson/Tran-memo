import { describe, expect, it } from "vitest";
import { compareVersions, createHlcClock } from "./hlc";

describe("HLC", () => {
  it("orders by timestamp, then counter, then device id", () => {
    const base = { time: "2026-11-29T10:00:00.000Z", device: "aaa" };
    const stamp = (time: string, counter: number, device: string) => ({
      hlc: `${time}|${String(counter).padStart(4, "0")}|${device}`,
      deviceId: device,
    });

    expect(
      compareVersions(
        stamp(base.time, 0, base.device),
        stamp("2026-11-29T10:00:01.000Z", 0, base.device),
      ),
    ).toBeLessThan(0);
    expect(
      compareVersions(stamp(base.time, 1, base.device), stamp(base.time, 2, base.device)),
    ).toBeLessThan(0);
    expect(
      compareVersions(stamp(base.time, 1, "aaa"), stamp(base.time, 1, "bbb")),
    ).toBeLessThan(0);
  });

  it("advances the counter when the clock has not moved", () => {
    const clock = createHlcClock("device-1", "2030-01-01T00:00:00.000Z|0007|device-1");
    expect(clock.next()).toMatch(/^2030-01-01T00:00:00\.000Z\|0008\|device-1$/);
  });

  it("jumps ahead of an observed remote stamp", () => {
    const clock = createHlcClock("device-1");
    clock.observe("2030-01-01T00:00:00.000Z|0003|device-2");
    expect(clock.next()).toMatch(/^2030-01-01T00:00:00\.000Z\|0004\|device-1$/);
  });
});

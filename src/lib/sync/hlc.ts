/**
 * Hybrid Logical Clock: ISO timestamp | zero-padded counter | device UUID.
 * String ordering alone is enough for a total order when timestamps are fixed
 * width, but parsing keeps the counter comparison numeric.
 */
export interface VersionStamp {
  hlc: string;
  deviceId: string;
}

interface ParsedHlc {
  time: number;
  counter: number;
  deviceId: string;
}

function parse(value: string): ParsedHlc {
  const parts = value.split("|");
  const time = Date.parse(parts[0] ?? "");
  const counter = Number(parts[1]);
  return {
    time: Number.isFinite(time) ? time : 0,
    counter: Number.isFinite(counter) ? counter : 0,
    deviceId: parts[2] ?? "",
  };
}

export function compareVersions(left: VersionStamp, right: VersionStamp): number {
  const a = parse(left.hlc);
  const b = parse(right.hlc);
  if (a.time !== b.time) return a.time < b.time ? -1 : 1;
  if (a.counter !== b.counter) return a.counter < b.counter ? -1 : 1;
  const device = a.deviceId.localeCompare(b.deviceId);
  return device !== 0 ? device : left.deviceId.localeCompare(right.deviceId);
}

export function createHlcClock(deviceId: string, lastSeen = "") {
  let last = parse(lastSeen);

  return {
    /** Observe a remote stamp so the next local write stays ahead of it. */
    observe(hlc: string) {
      const remote = parse(hlc);
      if (
        remote.time > last.time ||
        (remote.time === last.time && remote.counter > last.counter)
      ) {
        last = remote;
      }
    },
    next(): string {
      const wall = Date.now();
      if (wall <= last.time) {
        last = { ...last, counter: last.counter + 1 };
      } else {
        last = { time: wall, counter: 0, deviceId };
      }
      return `${new Date(last.time).toISOString()}|${String(last.counter).padStart(4, "0")}|${deviceId}`;
    },
  };
}

export interface VersionStamp {
  hlc: string;
  deviceId: string;
}

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

/**
 * HLCs are compared lexicographically. Clients emit fixed-width timestamps
 * with a fixed-width logical counter, so this preserves chronological order.
 */
export function compareHlc(left: string, right: string): number {
  return compareStrings(left, right);
}

/**
 * Total ordering used by the LWW resolver: HLC first, then device id.
 * Returns > 0 when `left` is newer.
 */
export function compareVersionStamps(left: VersionStamp, right: VersionStamp): number {
  const hlcOrder = compareHlc(left.hlc, right.hlc);
  return hlcOrder !== 0 ? hlcOrder : compareStrings(left.deviceId, right.deviceId);
}

export function isNewerVersion(left: VersionStamp, right: VersionStamp): boolean {
  return compareVersionStamps(left, right) > 0;
}

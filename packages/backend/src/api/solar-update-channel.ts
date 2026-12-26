// Solar Matter Energy follows its own release channel, not the upstream
// Matter Hub stable/alpha channel. The numeric suffix is increasing, not a
// generic SemVer prerelease to be compared with the upstream stable version.
export interface SolarRelease {
  tag_name: string;
  html_url: string;
  published_at: string;
  body?: string;
  draft?: boolean;
}

export const SOLAR_RELEASES_URL =
  "https://api.github.com/repos/Hood93/home-assistant-matter-hub/releases?per_page=100";

function solarVersionParts(version: string): number[] | undefined {
  const match = /^v?(\d+)\.(\d+)\.(\d+)-solar\.(\d+)$/.exec(version);
  if (!match) return undefined;
  const parts = match.slice(1).map(Number);
  return parts.every(Number.isSafeInteger) ? parts : undefined;
}

export function isSolarVersion(version: string): boolean {
  return solarVersionParts(version) !== undefined;
}

export function compareSolarVersions(
  first: string,
  second: string,
): number | undefined {
  const a = solarVersionParts(first);
  const b = solarVersionParts(second);
  if (!a || !b) return undefined;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  }
  return 0;
}

export function selectLatestSolarRelease(
  data: unknown,
): SolarRelease | undefined {
  if (!Array.isArray(data)) return undefined;
  let latest: SolarRelease | undefined;
  for (const entry of data) {
    if (
      !entry ||
      entry.draft ||
      typeof entry.tag_name !== "string" ||
      !isSolarVersion(entry.tag_name) ||
      typeof entry.html_url !== "string" ||
      typeof entry.published_at !== "string"
    ) {
      continue;
    }
    const candidate = entry as SolarRelease;
    if (
      !latest ||
      compareSolarVersions(candidate.tag_name, latest.tag_name) === 1
    ) {
      latest = candidate;
    }
  }
  return latest;
}

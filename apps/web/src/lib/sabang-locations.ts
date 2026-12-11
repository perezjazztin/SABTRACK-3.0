import type { User } from '@/types/auth';

export interface SabangLocation {
  name: string;
  sectorId: number;
  sectorName: string;
  days: string;
  scheduleDays: number[]; // 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
  timeWindow: string;
  bioDays: string;
  nonBioDays: string;
}

export const STD_WINDOW = '6:00 AM – 10:00 AM';

function sectorLocations(
  names: string[],
  base: Omit<SabangLocation, 'name'>
): SabangLocation[] {
  return names.map((name) => ({ name, ...base }));
}

export const OTHER_SABANG_LOCATION = 'Other location within Barangay Sabang';

export const SABANG_LOCATION_GROUPS: { label: string; sectorId: number; sectorCode: string }[] = [
  { label: 'Main Thoroughfare', sectorId: 1, sectorCode: 'GEN_LUNA_ST' },
  { label: 'Sector 1', sectorId: 2, sectorCode: 'SECTOR_MON_THU' },
  { label: 'Sector 2', sectorId: 3, sectorCode: 'SECTOR_TUE_FRI' },
  { label: 'Sector 3', sectorId: 4, sectorCode: 'SECTOR_WED_SAT' },
];

export const SABANG_SECTOR_OPTIONS: {
  sectorId: number;
  sectorCode: string;
  label: string;
  shortLabel: string;
}[] = [
  { sectorId: 1, sectorCode: 'GEN_LUNA_ST', label: 'Main Thoroughfare — General Luna St. (Daily)', shortLabel: 'Main Thoroughfare' },
  { sectorId: 2, sectorCode: 'SECTOR_MON_THU', label: 'Sector 1 (Monday & Thursday)', shortLabel: 'Sector 1' },
  { sectorId: 3, sectorCode: 'SECTOR_TUE_FRI', label: 'Sector 2 (Tuesday & Friday)', shortLabel: 'Sector 2' },
  { sectorId: 4, sectorCode: 'SECTOR_WED_SAT', label: 'Sector 3 (Wednesday & Saturday)', shortLabel: 'Sector 3' },
];

// Authoritative mapping of Barangay Sabang streets, subdivisions, and corridors to collection sectors.
export const SABANG_LOCATIONS: SabangLocation[] = [
  {
    name: 'General Luna St.',
    sectorId: 1,
    sectorName: 'General Luna St.',
    days: 'Daily Scheduled Pickup',
    scheduleDays: [1, 2, 3, 4, 5, 6, 0],
    timeWindow: '6:00 AM – 9:00 AM',
    bioDays: 'Mon, Wed, Fri, Sat, Sun',
    nonBioDays: 'Tue & Thu',
  },
  ...sectorLocations(
    ['Centro', 'Cabal', 'Duhatan', 'South Valley', 'Sauz', 'Llamar', 'Liams', 'Ladeco', 'Lynville', 'Athenians'],
    {
      sectorId: 2,
      sectorName: 'Sector 1',
      days: 'Monday & Thursday',
      scheduleDays: [1, 4],
      timeWindow: STD_WINDOW,
      bioDays: 'Monday & Thursday',
      nonBioDays: 'Monday & Thursday (Segregated)',
    }
  ),
  ...sectorLocations(
    ['Monte Claro', 'P. Laygo', 'GBLMIS', 'Monte Flora', 'Monte Carlo', 'Silverlaz', 'Sona', 'Greenville', 'Mindanao', 'Malleta'],
    {
      sectorId: 3,
      sectorName: 'Sector 2',
      days: 'Tuesday & Friday',
      scheduleDays: [2, 5],
      timeWindow: STD_WINDOW,
      bioDays: 'Tuesday & Friday',
      nonBioDays: 'Tuesday & Friday (Segregated)',
    }
  ),
  ...sectorLocations(
    ['City Park & 105', 'SVDL II (Phase 1-3)', 'SVDL III', 'Lucky Homes', 'Golden Homes', 'Bahayang Pilipino'],
    {
      sectorId: 4,
      sectorName: 'Sector 3',
      days: 'Wednesday & Saturday',
      scheduleDays: [3, 6],
      timeWindow: STD_WINDOW,
      bioDays: 'Wednesday & Saturday',
      nonBioDays: 'Wednesday & Saturday (with Recyclables)',
    }
  ),
];

export interface SectorDefinition {
  id: number;
  title: string;
  badge: string;
  scheduleSummary: string;
  timeWindow: string;
  subdivisions: string[];
  rulesHighlight: string;
}

export const SECTOR_CARDS: SectorDefinition[] = [
  {
    id: 1,
    title: 'General Luna St.',
    badge: 'Main Arterial Corridor',
    scheduleSummary: 'Daily Scheduled Collections',
    timeWindow: '6:00 AM – 9:00 AM',
    subdivisions: ['General Luna Street (Commercial & Residential)'],
    rulesHighlight:
      'Mon, Wed, Fri, Sat, Sun: Basurang Nabubulok | Tue & Thu: Basurang Hindi Nabubulok. Ilabas sa tapat bago dumating ang trak.',
  },
  {
    id: 2,
    title: 'Sector 1',
    badge: 'North & West Subdivisions',
    scheduleSummary: 'Every Monday & Thursday',
    timeWindow: STD_WINDOW,
    subdivisions: ['Centro', 'Cabal', 'Duhatan', 'South Valley', 'Sauz', 'Llamar', 'Liams', 'Ladeco', 'Lynville', 'Athenians'],
    rulesHighlight:
      'Ihiwalay ang nabubulok (berdeng sako) at di-nabubulok (itim/selyado). Mahigpit na ipinatutupad ang RA 9003 at Ordinance No. 01-2022.',
  },
  {
    id: 3,
    title: 'Sector 2',
    badge: 'Central & East Subdivisions',
    scheduleSummary: 'Every Tuesday & Friday',
    timeWindow: STD_WINDOW,
    subdivisions: ['P. Laygo', 'GBLMIS', 'Monte Claro', 'Monte Flora', 'Monte Carlo', 'Silverlaz', 'Sona', 'Greenville', 'Mindanao', 'Malleta'],
    rulesHighlight:
      'Curbside and corner pickup points. Mahigpit na ipinagbabawal ang paghalo ng basurang nabubulok at di-nabubulok.',
  },
  {
    id: 4,
    title: 'Sector 3',
    badge: 'South Communities & Housing',
    scheduleSummary: 'Every Wednesday & Saturday',
    timeWindow: STD_WINDOW,
    subdivisions: ['City Park & 105', 'SVDL II (Phase 1-3)', 'SVDL III', 'Lucky Homes', 'Golden Homes', 'Bahayang Pilipino'],
    rulesHighlight:
      'Tuwing Miyerkules at Sabado. Ang mga tuyong mareresiklo (bote, lata, karton) ay sinasabay sa hakot tuwing Sabado.',
  },
];

export function formatSectorLabel(label: string): string {
  return label.replace(/^(Sector [123]) \([^)]*\)$/, '$1');
}

export function findSabangLocation(value?: string | null): SabangLocation | null {
  if (!value) return null;
  const key = value.trim().toLowerCase();
  if (!key) return null;
  return SABANG_LOCATIONS.find((loc) => loc.name.toLowerCase() === key) ?? null;
}

export function getLocationsForSector(sectorId?: number | null): SabangLocation[] {
  if (!sectorId) return [];
  return SABANG_LOCATIONS.filter((loc) => loc.sectorId === sectorId);
}

export function isLocationInSector(streetName?: string | null, sectorId?: number | null): boolean {
  if (!streetName || !sectorId) return false;
  const match = findSabangLocation(streetName);
  return Boolean(match && match.sectorId === sectorId);
}

export function formatResidentLocationSummary(user: User | null): string | null {
  if (!user) return null;
  if (user.residential_location) {
    const matched = findSabangLocation(user.residential_location);
    if (matched) return formatLocationOptionLabel(matched);
    return user.area_name ? `${user.residential_location} — ${formatSectorLabel(user.area_name)}` : user.residential_location;
  }
  if (user.area_id) {
    const sectorOpt = SABANG_SECTOR_OPTIONS.find((s) => s.sectorId === user.area_id);
    if (sectorOpt) return sectorOpt.label;
    if (user.area_name) return user.area_name;
  }
  return null;
}

export function formatLocationOptionLabel(loc: SabangLocation): string {
  return loc.sectorId === 1 ? `${loc.name} — Main Thoroughfare` : `${loc.name} — ${loc.sectorName}`;
}

export function formatIncidentAreaLabel(
  incidentLocation?: string | null,
  areaName?: string | null
): string | null {
  if (incidentLocation) {
    if (incidentLocation === OTHER_SABANG_LOCATION) {
      return areaName
        ? `${OTHER_SABANG_LOCATION} — ${formatSectorLabel(areaName)}`
        : `${OTHER_SABANG_LOCATION} (Unassigned area)`;
    }
    const matched = findSabangLocation(incidentLocation);
    if (matched) {
      return formatLocationOptionLabel(matched);
    }
    return areaName ? `${incidentLocation} — ${formatSectorLabel(areaName)}` : incidentLocation;
  }
  return areaName ? formatSectorLabel(areaName) : null;
}

export interface ResidentSavedLocationResolution {
  location: SabangLocation | null;
  assignedSectorLabel: string | null;
}

function matchStreetAddressToLocation(
  streetAddress: string,
  preferredSectorId?: number | null
): SabangLocation | null {
  const normalized = streetAddress.trim().toLowerCase();
  if (!normalized) return null;

  const exact = findSabangLocation(normalized);
  if (exact) return exact;

  // Match longer subdivision names first so partial tokens do not shadow exact names.
  const candidates = [...SABANG_LOCATIONS]
    .sort((a, b) => b.name.length - a.name.length)
    .filter((loc) => {
      const needle = loc.name.toLowerCase();
      return normalized.includes(needle) || (loc.sectorId === 1 && normalized.includes('general luna'));
    });

  if (candidates.length === 0) return null;
  if (preferredSectorId) {
    const sectorMatch = candidates.find((loc) => loc.sectorId === preferredSectorId);
    if (sectorMatch) return sectorMatch;
  }
  return candidates[0];
}

/**
 * Resolves a resident's saved residential street/subdivision prioritizing the authoritative
 * database record (`residential_location` and `area_id`), falling back to legacy profile
 * preferences only when `residential_location` has not been set in the database.
 */
export function resolveResidentSavedLocation(user: User | null): ResidentSavedLocationResolution {
  if (!user) return { location: null, assignedSectorLabel: null };

  const sectorCard = user.area_id ? SECTOR_CARDS.find((card) => card.id === user.area_id) ?? null : null;
  const assignedSectorLabel = sectorCard ? sectorCard.title : null;

  // 1. Authoritative saved residential location from authenticated User record.
  if (user.residential_location) {
    const dbMatch = findSabangLocation(user.residential_location);
    if (dbMatch && (!user.area_id || user.area_id === dbMatch.sectorId || user.area_id > 4)) {
      return { location: dbMatch, assignedSectorLabel: dbMatch.sectorName };
    }
  }

  // 2. If user's registered area maps uniquely to a single street (General Luna St.), preselect it.
  if (user.area_id) {
    const sectorMatches = SABANG_LOCATIONS.filter((loc) => loc.sectorId === user.area_id);
    if (sectorMatches.length === 1) {
      return { location: sectorMatches[0], assignedSectorLabel };
    }
  }

  // 3. Legacy fallback only when database `residential_location` is unset.
  if (!user.residential_location && typeof window !== 'undefined') {
    try {
      const raw = window.localStorage?.getItem(`sabtrack_resident_profile_prefs:${user.id}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { streetAddress?: unknown };
        if (typeof parsed.streetAddress === 'string') {
          const matched = matchStreetAddressToLocation(parsed.streetAddress, user.area_id);
          if (matched && (!user.area_id || user.area_id > 4 || matched.sectorId === user.area_id)) {
            return { location: matched, assignedSectorLabel };
          }
        }
      }
    } catch {
      // Ignore unavailable or malformed localStorage preferences.
    }
  }

  // Do not arbitrarily guess a subdivision when a sector covers multiple streets.
  return { location: null, assignedSectorLabel };
}

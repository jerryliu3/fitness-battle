import { raceCoordinate } from "./race-course";
import type { SportingWorldPin } from "./sporting-world";
import type { SportId } from "./compete/sports";

export type SportingAtlasRace = {
  sport: SportId;
  periodStart: string;
  periodEnd: string;
  distanceM: number;
  place: number;
  fieldSize: number;
  courseName: string | null;
  city: string | null;
  countryCode: string | null;
  coordinate: unknown;
};

type Destination = {
  pin: SportingWorldPin;
  countryCode: string | null;
  distanceM: number;
  races: SportingAtlasRace[];
};

export function sportingAtlasDestinations(receipts: readonly SportingAtlasRace[]) {
  const cities = new Map<string, Destination>();
  const seen = new Set<string>();
  let unmapped = 0;
  for (const race of receipts) {
    const key = `${race.sport}:${race.periodStart}`;
    if (seen.has(key) || !Number.isFinite(race.distanceM) || race.distanceM <= 0) continue;
    seen.add(key);
    if (!race.city || !race.courseName || !raceCoordinate(race.coordinate)) {
      unmapped += 1;
      continue;
    }
    const id = JSON.stringify([race.countryCode, race.city]);
    const city = cities.get(id) ?? {
      pin: {
        id, kind: "gps", targetSection: "enrolled", targetKey: race.sport,
        title: race.city, shortLabel: race.city,
        coordinate: race.coordinate,
        sport: race.sport, sportName: "", location: race.city,
        registered: false, activeWeek: false, status: null,
      },
      countryCode: race.countryCode,
      distanceM: 0,
      races: [],
    };
    city.distanceM += race.distanceM;
    city.races.push(race);
    cities.set(id, city);
  }
  return {
    cities: [...cities.values()].sort((a, b) => b.distanceM - a.distanceM || a.pin.title.localeCompare(b.pin.title)),
    unmapped,
  };
}

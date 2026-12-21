import { createRaceCourse, raceCoordinate, raceCoursePosition } from "./race-course";
import { simplifyCoordinates, type LngLat } from "./routeGeoUtils";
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
  courseCoordinates?: unknown;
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
    const key = sportingAtlasRaceId(race);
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


export type SportingAtlasRoute = {
  id: string;
  destinationId: string;
  countryCode: string | null;
  coordinates: LngLat[];
  distanceM: number;
};

export function sportingAtlasRaceId(race: SportingAtlasRace): string {
  return `${race.sport}:${race.periodStart}`;
}

export function sportingAtlasRoutes(atlas: ReturnType<typeof sportingAtlasDestinations>): SportingAtlasRoute[] {
  return atlas.cities.flatMap(city => city.races.flatMap(race => {
    const raw = race.courseCoordinates;
    if (!Array.isArray(raw) || !raw.every(raceCoordinate)) return [];
    try {
      const course = createRaceCourse(race.courseName ?? "", raw);
      // After the first full traverse, additional distance retraces this same line.
      const finish = raceCoursePosition(course, Math.min(course.length, race.distanceM));
      const prefix = [...course.coordinates.slice(0, finish.segment + 1), finish.coordinate];
      return [{
        id: sportingAtlasRaceId(race),
        destinationId: city.pin.id,
        countryCode: city.countryCode,
        coordinates: simplifyCoordinates(prefix, { tolerance: 0.00003 }),
        distanceM: race.distanceM,
      }];
    } catch {
      return [];
    }
  }));
}

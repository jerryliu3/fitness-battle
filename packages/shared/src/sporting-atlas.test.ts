import { expect, it } from "vitest";
import { sportingAtlasDestinations, sportingAtlasRoutes, type SportingAtlasRace } from "./sporting-atlas";

const race: SportingAtlasRace = {
  sport: "running", periodStart: "2026-11-16T05:00:00Z", periodEnd: "2026-11-23T05:00:00Z",
  distanceM: 4500, place: 1, fieldSize: 4, courseName: "Central Park",
  city: "New York", countryCode: "US", coordinate: [-73.97, 40.76],
};

it("aggregates distinct credited results by city and country, skipping missing destinations", () => {
  const atlas = sportingAtlasDestinations([
    race, race,
    { ...race, sport: "cycling", courseName: "New York Marathon course", distanceM: 6000 },
    { ...race, periodStart: race.periodEnd, coordinate: null },
    { ...race, periodStart: "2026-11-30T05:00:00Z", countryCode: "CA", distanceM: 800 },
  ]);
  expect(atlas.unmapped).toBe(1);
  expect(atlas.cities.map(city => [city.countryCode, city.distanceM, city.races.length])).toEqual([
    ["US", 10500, 2], ["CA", 800, 1],
  ]);
});

it("draws each credited distance along the archived course and supports older receipts", () => {
  const courseCoordinates = [[-73.97, 40.76], [-73.96, 40.76], [-73.95, 40.76]];
  const atlas = sportingAtlasDestinations([
    { ...race, courseCoordinates, distanceM: 400 },
    { ...race, sport: "cycling", courseCoordinates, distanceM: 3000 },
    { ...race, periodStart: race.periodEnd },
    { ...race, periodStart: "2026-11-30T05:00:00Z", courseCoordinates: [courseCoordinates[0], ["invalid", 0]] },
  ]);
  const routes = sportingAtlasRoutes(atlas);
  expect(routes).toHaveLength(2);
  const [run, ride] = routes;
  expect(run.coordinates[0]).toEqual(courseCoordinates[0]);
  expect(run.coordinates.at(-1)![0]).toBeGreaterThan(-73.97);
  expect(run.coordinates.at(-1)![0]).toBeLessThan(-73.96);
  expect(ride.coordinates.at(-1)).toEqual(courseCoordinates.at(-1));
});

import { expect, it } from "vitest";
import { sportingAtlasDestinations, type SportingAtlasRace } from "./sporting-atlas";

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

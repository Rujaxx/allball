const BracketPlacement = require("../BracketPlacement");
const {
  createSeedingFromPoolStandings,
  createSeedingFromDivisionStandings,
} = require("../populateBracket");

describe("populateBracket", () => {
  describe("createSeedingFromPoolStandings", () => {
    describe("standard", () => {
      test("2 pools of 4", () => {
        const seeding = createSeedingFromPoolStandings(
          FIXTURE_POOL_STANDINGS_2_POOLS_OF_4,
          BracketPlacement.Standard
        );

        expect(seeding).toStrictEqual([
          "1st-in-a",
          "4th-in-a",

          "2nd-in-a",
          "3rd-in-a",

          "1st-in-b",
          "4th-in-b",

          "2nd-in-b",
          "3rd-in-b",
        ]);
      });

      test("2 pools of 5", () => {
        const seeding = createSeedingFromPoolStandings(
          FIXTURE_POOL_STANDINGS_2_POOLS_OF_5,
          BracketPlacement.Standard
        );

        // ┌────────────────┬────────────────┐
        // │    Round 1     │    Round 2     │
        // ├────────────────┼────────────────┤
        expect(seeding).toStrictEqual([
          "1st-in-a", // ───┐
          null, // ─────────┴── 1st-in-a

          "5th-in-a", // ───┐
          "4th-in-a", // ───┴── worst in a

          "2nd-in-a", // ───┐
          null, // ─────────┴── 2nd-in-a

          "3rd-in-a", // ───┐
          null, // ─────────┴── 3rd-in-a

          "1st-in-b", // ───┐
          null, // ─────────┴── 1st-in-b

          "5th-in-b", // ───┐
          "4th-in-b", // ───┴── worst in b

          "2nd-in-b", // ───┐
          null, // ─────────┴── 2nd-in-b

          "3rd-in-b", // ───┐
          null, // ─────────┴── 3rd-in-b
        ]);
      });

      test("mixed pools 10 participants with BYEs", () => {
        const seeding = createSeedingFromPoolStandings(
          FIXTURE_POOL_STANDINGS_MIXED_POOLS_BYES,
          BracketPlacement.Standard
        );

        // ┌────────────────┬────────────────┐
        // │    Round 1     │    Round 2     │
        // ├────────────────┼────────────────┤
        expect(seeding).toStrictEqual([
          "1st-in-a", // ───┐
          null, // ─────────┴── 1st-in-a

          "3rd-in-a", // ───┐
          "2nd-in-a", // ───┴── worst in a

          "1st-in-b", // ───┐
          null, // ─────────┴── 1st-in-b

          "2nd-in-b", // ───┐
          null, // ─────────┴── worst in b (nothing in b anymore)

          "1st-in-c", // ───┐
          null, // ─────────┴── 1st-in-c

          "5th-in-c", // ───┐
          "4th-in-c", // ───┴── worst in c

          "2nd-in-c", // ───┐
          null, // ─────────┴── 2nd-in-c

          "3rd-in-c", // ───┐
          null, // ─────────┴── 3rd-in-c
        ]);
      });
    });

    describe("balanced", () => {
      test("2 pools of 4", () => {
        const seeding = createSeedingFromPoolStandings(
          FIXTURE_POOL_STANDINGS_2_POOLS_OF_4,
          BracketPlacement.Balanced
        );

        expect(seeding).toStrictEqual([
          "1st-in-a",
          "4th-in-b",

          "1st-in-b",
          "4th-in-a",

          "2nd-in-b",
          "3rd-in-a",

          "2nd-in-a",
          "3rd-in-b",
        ]);
      });

      test("2 pools of 5", () => {
        const seeding = createSeedingFromPoolStandings(
          FIXTURE_POOL_STANDINGS_2_POOLS_OF_5,
          BracketPlacement.Balanced
        );

        // ┌────────────────┬────────────────┐
        // │    Round 1     │    Round 2     │
        // ├────────────────┼────────────────┤
        expect(seeding).toStrictEqual([
          "1st-in-a", // ───┐
          null, // ─────────┴── 1st-in-a

          "5th-in-b", // ───┐
          "4th-in-b", // ───┴── worst in b

          "1st-in-b", // ───┐
          null, // ─────────┴── 1st-in-b

          "5th-in-a", // ───┐
          "4th-in-a", // ───┴── worst in a

          "2nd-in-b", // ───┐
          null, // ─────────┴── 2nd-in-b

          "3rd-in-a", // ───┐
          null, // ─────────┴── 3rd-in-a

          "2nd-in-a", // ───┐
          null, // ─────────┴── 2nd-in-a

          "3rd-in-b", // ───┐
          null, // ─────────┴── 3rd-in-b
        ]);
      });

      test("2 pools of 8", () => {
        const seeding = createSeedingFromPoolStandings(
          FIXTURE_POOL_STANDINGS_2_POOLS_OF_8,
          BracketPlacement.Balanced
        );

        expect(seeding).toStrictEqual([
          "1st-in-a",
          "8th-in-b",

          "1st-in-b",
          "8th-in-a",

          "2nd-in-a",
          "7th-in-b",

          "2nd-in-b",
          "7th-in-a",

          "3rd-in-b",
          "6th-in-a",

          "3rd-in-a",
          "6th-in-b",

          "4th-in-b",
          "5th-in-a",

          "4th-in-a",
          "5th-in-b",
        ]);
      });

      test("4 pools of 4", () => {
        const seeding = createSeedingFromPoolStandings(
          FIXTURE_POOL_STANDINGS_4_POOLS_OF_4,
          BracketPlacement.Balanced
        );

        expect(seeding).toStrictEqual([
          "1st-in-a",
          "4th-in-b",

          "1st-in-c",
          "4th-in-d",

          "1st-in-d",
          "4th-in-c",

          "1st-in-b",
          "4th-in-a",

          "2nd-in-d",
          "3rd-in-c",

          "2nd-in-b",
          "3rd-in-a",

          "2nd-in-a",
          "3rd-in-b",

          "2nd-in-c",
          "3rd-in-d",
        ]);
      });

      test("8 pools of 2", () => {
        const seeding = createSeedingFromPoolStandings(
          FIXTURE_POOL_STANDINGS_8_POOLS_OF_2,
          BracketPlacement.Balanced
        );

        expect(seeding).toStrictEqual([
          "1st-in-a",
          "2nd-in-b",

          "1st-in-c",
          "2nd-in-d",

          "1st-in-e",
          "2nd-in-f",

          "1st-in-g",
          "2nd-in-h",

          "1st-in-h",
          "2nd-in-g",

          "1st-in-f",
          "2nd-in-e",

          "1st-in-d",
          "2nd-in-c",

          "1st-in-b",
          "2nd-in-a",
        ]);
      });

      test("mixed pools 16 participants", () => {
        const seeding = createSeedingFromPoolStandings(
          FIXTURE_POOL_STANDINGS_MIXED_POOLS,
          BracketPlacement.Balanced
        );

        expect(seeding).toStrictEqual([
          "1st-in-a",
          "2nd-in-b",

          "1st-in-c",
          "6th-in-d",

          "1st-in-d",
          "5th-in-c",

          "1st-in-b",
          "3rd-in-a",

          "2nd-in-d",
          "4th-in-c",

          "2nd-in-a", // nothing in b anymore
          "3rd-in-c", // nothing in a anymore

          "3rd-in-d", // nothing in a anymore
          "5th-in-d", // nothing in b anymore

          "2nd-in-c",
          "4th-in-d",
        ]);
      });

      test("mixed pools 10 participants with BYEs", () => {
        const seeding = createSeedingFromPoolStandings(
          FIXTURE_POOL_STANDINGS_MIXED_POOLS_BYES,
          BracketPlacement.Balanced
        );

        // ┌────────────────┬────────────────┐
        // │    Round 1     │    Round 2     │
        // ├────────────────┼────────────────┤
        expect(seeding).toStrictEqual([
          "1st-in-a", // ───┐
          null, // ─────────┴── 1st-in-a

          "2nd-in-b", // ───┐
          "1st-in-b", // ───┴── worst in b

          "1st-in-c", // ───┐
          null, // ─────────┴── 1st-in-c

          "5th-in-c", // ───┐
          "4th-in-c", // ───┴── worst in c

          "2nd-in-a", // ───┐
          null, // ─────────┴── 2nd-in-a (nothing in b anymore)

          "3rd-in-c", // ───┐
          null, // ─────────┴── 3rd-in-c

          "3rd-in-a", // ───┐
          null, // ─────────┴── 3rd-in-a (nothing in b anymore)

          "2nd-in-c", // ───┐
          null, // ─────────┴── 2nd-in-c (nothing in a anymore)
        ]);
      });
    });
  });

  // We don't change the ordering inside createSeedingFromDivisionStandings
  // (we have brackets-manager handle it instead) so this seeding is not
  // rearranged.
  // The only thing this method does is add the correct number of byes.
  describe("createSeedingFromDivisionStandings", () => {
    test("2 pools of 4", () => {
      expect(
        createSeedingFromDivisionStandings(
          FIXTURE_DIVISION_STANDINGS_2_POOLS_OF_4.map((x) => x.id)
        )
      ).toStrictEqual(["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"]);
    });
    test("2 pools of 3", () => {
      expect(
        createSeedingFromDivisionStandings(
          FIXTURE_DIVISION_STANDINGS_2_POOLS_OF_4.map((x) => x.id).slice(0, 6)
        )
      ).toStrictEqual(["1st", "2nd", "3rd", "4th", "5th", "6th", null, null]);
    });
  });
});

const FIXTURE_POOL_STANDINGS_2_POOLS_OF_4 = [
  {
    poolId: "pool-a",
    standings: [
      { id: "1st-in-a", position: 1 },
      { id: "2nd-in-a", position: 2 },
      { id: "3rd-in-a", position: 3 },
      { id: "4th-in-a", position: 4 },
    ],
  },
  {
    poolId: "pool-b",
    standings: [
      { id: "1st-in-b", position: 1 },
      { id: "2nd-in-b", position: 2 },
      { id: "3rd-in-b", position: 3 },
      { id: "4th-in-b", position: 4 },
    ],
  },
];

const FIXTURE_POOL_STANDINGS_2_POOLS_OF_5 = [
  {
    poolId: "pool-a",
    standings: [
      { id: "1st-in-a", position: 1 },
      { id: "2nd-in-a", position: 2 },
      { id: "3rd-in-a", position: 3 },
      { id: "4th-in-a", position: 4 },
      { id: "5th-in-a", position: 5 },
    ],
  },
  {
    poolId: "pool-b",
    standings: [
      { id: "1st-in-b", position: 1 },
      { id: "2nd-in-b", position: 2 },
      { id: "3rd-in-b", position: 3 },
      { id: "4th-in-b", position: 4 },
      { id: "5th-in-b", position: 5 },
    ],
  },
];

const FIXTURE_POOL_STANDINGS_2_POOLS_OF_8 = [
  {
    poolId: "pool-a",
    standings: [
      { id: "1st-in-a", position: 1 },
      { id: "2nd-in-a", position: 2 },
      { id: "3rd-in-a", position: 3 },
      { id: "4th-in-a", position: 4 },
      { id: "5th-in-a", position: 5 },
      { id: "6th-in-a", position: 6 },
      { id: "7th-in-a", position: 7 },
      { id: "8th-in-a", position: 8 },
    ],
  },
  {
    poolId: "pool-b",
    standings: [
      { id: "1st-in-b", position: 1 },
      { id: "2nd-in-b", position: 2 },
      { id: "3rd-in-b", position: 3 },
      { id: "4th-in-b", position: 4 },
      { id: "5th-in-b", position: 5 },
      { id: "6th-in-b", position: 6 },
      { id: "7th-in-b", position: 7 },
      { id: "8th-in-b", position: 8 },
    ],
  },
];

const FIXTURE_POOL_STANDINGS_4_POOLS_OF_4 = [
  {
    poolId: "pool-a",
    standings: [
      { id: "1st-in-a", position: 1 },
      { id: "2nd-in-a", position: 2 },
      { id: "3rd-in-a", position: 3 },
      { id: "4th-in-a", position: 4 },
    ],
  },
  {
    poolId: "pool-b",
    standings: [
      { id: "1st-in-b", position: 1 },
      { id: "2nd-in-b", position: 2 },
      { id: "3rd-in-b", position: 3 },
      { id: "4th-in-b", position: 4 },
    ],
  },
  {
    poolId: "pool-c",
    standings: [
      { id: "1st-in-c", position: 1 },
      { id: "2nd-in-c", position: 2 },
      { id: "3rd-in-c", position: 3 },
      { id: "4th-in-c", position: 4 },
    ],
  },
  {
    poolId: "pool-d",
    standings: [
      { id: "1st-in-d", position: 1 },
      { id: "2nd-in-d", position: 2 },
      { id: "3rd-in-d", position: 3 },
      { id: "4th-in-d", position: 4 },
    ],
  },
];

const FIXTURE_POOL_STANDINGS_8_POOLS_OF_2 = [
  {
    poolId: "pool-a",
    standings: [
      { id: "1st-in-a", position: 1 },
      { id: "2nd-in-a", position: 2 },
    ],
  },
  {
    poolId: "pool-b",
    standings: [
      { id: "1st-in-b", position: 1 },
      { id: "2nd-in-b", position: 2 },
    ],
  },
  {
    poolId: "pool-c",
    standings: [
      { id: "1st-in-c", position: 1 },
      { id: "2nd-in-c", position: 2 },
    ],
  },
  {
    poolId: "pool-d",
    standings: [
      { id: "1st-in-d", position: 1 },
      { id: "2nd-in-d", position: 2 },
    ],
  },
  {
    poolId: "pool-e",
    standings: [
      { id: "1st-in-e", position: 1 },
      { id: "2nd-in-e", position: 2 },
    ],
  },
  {
    poolId: "pool-f",
    standings: [
      { id: "1st-in-f", position: 1 },
      { id: "2nd-in-f", position: 2 },
    ],
  },
  {
    poolId: "pool-g",
    standings: [
      { id: "1st-in-g", position: 1 },
      { id: "2nd-in-g", position: 2 },
    ],
  },
  {
    poolId: "pool-h",
    standings: [
      { id: "1st-in-h", position: 1 },
      { id: "2nd-in-h", position: 2 },
    ],
  },
];

const FIXTURE_POOL_STANDINGS_MIXED_POOLS = [
  {
    poolId: "pool-a",
    standings: [
      { id: "1st-in-a", position: 1 },
      { id: "2nd-in-a", position: 2 },
      { id: "3rd-in-a", position: 3 },
    ],
  },
  {
    poolId: "pool-b",
    standings: [
      { id: "1st-in-b", position: 1 },
      { id: "2nd-in-b", position: 2 },
    ],
  },
  {
    poolId: "pool-c",
    standings: [
      { id: "1st-in-c", position: 1 },
      { id: "2nd-in-c", position: 2 },
      { id: "3rd-in-c", position: 3 },
      { id: "4th-in-c", position: 4 },
      { id: "5th-in-c", position: 5 },
    ],
  },
  {
    poolId: "pool-d",
    standings: [
      { id: "1st-in-d", position: 1 },
      { id: "2nd-in-d", position: 2 },
      { id: "3rd-in-d", position: 3 },
      { id: "4th-in-d", position: 4 },
      { id: "5th-in-d", position: 5 },
      { id: "6th-in-d", position: 6 },
    ],
  },
];

// 10 participants (6 BYEs)
const FIXTURE_POOL_STANDINGS_MIXED_POOLS_BYES = [
  {
    poolId: "pool-a",
    standings: [
      { id: "1st-in-a", position: 1 },
      { id: "2nd-in-a", position: 2 },
      { id: "3rd-in-a", position: 3 },
    ],
  },
  {
    poolId: "pool-b",
    standings: [
      { id: "1st-in-b", position: 1 },
      { id: "2nd-in-b", position: 2 },
    ],
  },
  {
    poolId: "pool-c",
    standings: [
      { id: "1st-in-c", position: 1 },
      { id: "2nd-in-c", position: 2 },
      { id: "3rd-in-c", position: 3 },
      { id: "4th-in-c", position: 4 },
      { id: "5th-in-c", position: 5 },
    ],
  },
];

const FIXTURE_DIVISION_STANDINGS_2_POOLS_OF_4 = [
  { id: "1st", position: 1 },
  { id: "2nd", position: 2 },
  { id: "3rd", position: 3 },
  { id: "4th", position: 4 },
  { id: "5th", position: 5 },
  { id: "6th", position: 6 },
  { id: "7th", position: 7 },
  { id: "8th", position: 8 },
];

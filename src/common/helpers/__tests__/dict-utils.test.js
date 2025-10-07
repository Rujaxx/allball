const { indexById, indexByProperty } = require("../dict-utils");

describe("dict-utils", () => {
  test("indexById", () => {
    expect(indexById(null)).toStrictEqual({});
    expect(indexById([])).toStrictEqual({});
    expect(indexById([{ _id: 1, name: "1" }])).toStrictEqual({
      1: { _id: 1, name: "1" },
    });
    expect(
      indexById([
        { _id: "1", name: "1" },
        { _id: "2", name: "2" },
      ])
    ).toStrictEqual({ 1: { _id: "1", name: "1" }, 2: { _id: "2", name: "2" } });
  });

  test("indexByProperty", () => {
    expect(indexByProperty(null, (x) => x.otherId)).toStrictEqual({});
    expect(indexByProperty([], (x) => x.otherId)).toStrictEqual({});
    expect(
      indexByProperty([{ _id: 1, otherId: "A" }], (x) => x.otherId)
    ).toStrictEqual({ A: [{ _id: 1, otherId: "A" }] });
    expect(
      indexByProperty(
        [
          { _id: 1, otherId: "A" },
          { _id: 2, otherId: "B" },
        ],
        (x) => x.otherId
      )
    ).toStrictEqual({
      A: [{ _id: 1, otherId: "A" }],
      B: [{ _id: 2, otherId: "B" }],
    });
    expect(
      indexByProperty(
        [
          { _id: 1, otherId: "A" },
          { _id: 2, otherId: "A" },
        ],
        (x) => x.otherId
      )
    ).toStrictEqual({
      A: [
        { _id: 1, otherId: "A" },
        { _id: 2, otherId: "A" },
      ],
    });
  });
});

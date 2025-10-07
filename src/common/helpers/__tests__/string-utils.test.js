const { stringIsYes, stringRemoveMiddle } = require("../string-utils");

describe("string-utils", () => {
  test("stringIsYes", () => {
    expect(stringIsYes(undefined)).toBeFalsy();
    expect(stringIsYes(null)).toBeFalsy();
    expect(stringIsYes("")).toBeFalsy();

    expect(stringIsYes("n")).toBeFalsy();
    expect(stringIsYes("N")).toBeFalsy();
    expect(stringIsYes("no")).toBeFalsy();
    expect(stringIsYes("No")).toBeFalsy();

    expect(stringIsYes("y")).toBeTruthy();
    expect(stringIsYes("Y")).toBeTruthy();
    expect(stringIsYes("yes")).toBeTruthy();
    expect(stringIsYes("Yes")).toBeTruthy();

    expect(stringIsYes("f")).toBeFalsy();
    expect(stringIsYes("F")).toBeFalsy();

    expect(stringIsYes("t")).toBeTruthy();
    expect(stringIsYes("T")).toBeTruthy();
  });

  test("stringRemoveMiddle", () => {
    expect(stringRemoveMiddle(undefined)).toStrictEqual(undefined);
    expect(stringRemoveMiddle(null)).toStrictEqual(null);
    expect(stringRemoveMiddle("abc")).toStrictEqual("abc");
    expect(stringRemoveMiddle("abcdefghijklmnopqrs")).toStrictEqual(
      "abcdefghijklmnopqrs"
    );
    expect(stringRemoveMiddle("abcdefghijklmnopqrst")).toStrictEqual(
      "abcdefgh...mnopqrst"
    );
    expect(stringRemoveMiddle("abcdefghijklmnopqrst", 15)).toStrictEqual(
      "abcdefghijklmnopqrst"
    );
    expect(
      stringRemoveMiddle("abcdefghijklmnopqrstuvwxyz01234567890ABCDEFG")
    ).toStrictEqual("abcdefgh...0ABCDEFG");
    expect(
      stringRemoveMiddle("abcdefghijklmnopqrstuvwxyz01234567890ABCDEFG", 15, 15)
    ).toStrictEqual("abcdefghijklmno...34567890ABCDEFG");
  });
});

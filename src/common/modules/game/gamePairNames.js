/**
 * @param division
 * @param useProcessedLevel Set to true to use getDivisionLevelLetter to
 * get the letter to use for the division level. Set it to false to use
 * the first letter of division.level. (I'm not sure why we have this
 * distinction but preserving the behavior.)
 */
function makeDivisionDescriptor(division, useProcessedLevel) {
  const level = useProcessedLevel
    ? getDivisionLevelLetter(division)
    : division.level?.charAt(0).toUpperCase()
    ? division.level?.charAt(0).toUpperCase()
    : "";
  const genderLetter = getGenderLetter(division);
  const range = makeDivisionRangeStr(division);
  return genderLetter + range + level;
}

function makePairName(division1, division2) {
  const divName = makeDivisionDescriptor(division1, true);
  if (division1._id.toString() === division2._id.toString()) {
    return `${divName} vs ${divName}`;
  }

  const divName2 = makeDivisionDescriptor(division2, true);
  return `${divName} vs ${divName2}`;
}

function getDivisionLevelLetter(division) {
  switch (division.selectedLevel || division.level) {
    case "elite":
      return "A";
    case "competitive":
      return "B";
    case "developmental":
      return "C";
    case "learning":
      return "D";
    default:
      return "A";
  }
}

function getGenderLetter(division) {
  const g = division.gender;
  return g === "Female" || g === "female" ? "F" : "M";
}

function makeDivisionRangeStr(division) {
  return division.minAge !== division.maxAge
    ? division.minAge + "-" + division.maxAge
    : division.minAge;
}

module.exports = {
  makeDivisionDescriptor,
  makePairName,
};

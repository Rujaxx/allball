const { calcGeodistance, calcGeodistanceLatLon } = require("../geodistance");

// Results can be compared against https://www.nhc.noaa.gov/gccalc.shtml
// Use "statute miles" and make sure you get the N/S and E/W settings right.

// Note that these numbers are [latitude, longitude], like they should be.
// Our database has entries that are the wrong way around, but that
// madness should stay contained.

const dharamshala = [32.1976, 76.3258];
const maracana = [-22.91210887925133, -43.23043475305749];
const oak = [37.75021923594613, -122.20287733859479];
const pune = [18.6745, 73.7065];
const sf = [37.767845139946004, -122.38745495112495];
const slc = [40.76821122107657, -111.90112990989469];
const sydney = [-33.89168250290021, 151.22471243748987];

describe("geodistance", () => {
  test("calcGeodistance", () => {
    expect(calcGeodistance(0, 0, 0, 0)).toStrictEqual(0);
    expect(calcGeodistance(90, 0, -90, 0)).toBeCloseTo(12428);
    expect(calcGeodistance(90, 90, -90, -90)).toBeCloseTo(12428);
    expect(calcGeodistance(pune[0], pune[1], pune[0], pune[1])).toStrictEqual(
      0
    );
    expect(
      calcGeodistance(dharamshala[0], dharamshala[1], pune[0], pune[1])
    ).toBeCloseTo(948);
    expect(calcGeodistanceLatLon(maracana, pune)).toBeCloseTo(8377);
    expect(calcGeodistanceLatLon(sf, pune)).toBeCloseTo(8393);
    expect(calcGeodistanceLatLon(sydney, pune)).toBeCloseTo(6248);
    expect(calcGeodistanceLatLon(sf, maracana)).toBeCloseTo(6616);
    expect(calcGeodistanceLatLon(sf, slc)).toBeCloseTo(597);
    expect(calcGeodistanceLatLon(sf, oak)).toBeCloseTo(10);
  });
});

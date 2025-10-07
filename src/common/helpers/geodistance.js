const earthRadiusMiles = 3956;

/**
 * @return {number} The geodesic distance between the two given lat / long
 * pairs, in miles, rounded to the nearest mile.
 */
function calcGeodistance(lat1, lon1, lat2, lon2) {
  const radian1 = (lat1 * Math.PI) / 180; // φ, λ in radians
  const radian2 = (lat2 * Math.PI) / 180;
  const sign1 = ((lat2 - lat1) * Math.PI) / 180;
  const sign2 = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(sign1 / 2) * Math.sin(sign1 / 2) +
    Math.cos(radian1) *
      Math.cos(radian2) *
      Math.sin(sign2 / 2) *
      Math.sin(sign2 / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(earthRadiusMiles * c);
}

/**
 * Call `calcGeodistance` with the given pairs, treating them as
 * [latitude, longitude].  Note that this is the conventional way around,
 * but we have records in the database that are the wrong way around.
 * See `calcGeodistanceLonLat`.
 */
function calcGeodistanceLatLon(loc1, loc2) {
  const lat1 = loc1?.length > 0 ? loc1[0] : 0;
  const lon1 = loc1?.length > 1 ? loc1[1] : 0;
  const lat2 = loc2?.length > 0 ? loc2[0] : 0;
  const lon2 = loc2?.length > 1 ? loc2[1] : 0;

  return calcGeodistance(lat1, lon1, lat2, lon2);
}

/**
 * [longitude, latitude] is required for Geospatial Queries in Mongodb Documentation : "https://www.mongodb.com/docs/manual/geospatial-queries/#geospatial-data"
 */
function calcGeodistanceLonLat(loc1, loc2) {
  const lat1 = loc1?.length > 0 ? loc1[0] : 0;
  const lon1 = loc1?.length > 1 ? loc1[1] : 0;
  const lat2 = loc2?.length > 0 ? loc2[0] : 0;
  const lon2 = loc2?.length > 1 ? loc2[1] : 0;

  return calcGeodistance(lat1, lon1, lat2, lon2);
}

module.exports = {
  calcGeodistance,
  calcGeodistanceLatLon,
  calcGeodistanceLonLat,
};

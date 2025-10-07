const { calcGeodistanceLonLat } = require("../../common/helpers/geodistance");

async function getNearestVenueByMinutesInTravel({
  teamCoordinates,
  venueLocation,
  minutes,
  autoScheduler = false,
}) {
  try {
    let finalArray = [];
    for (let x = 0; x < venueLocation.length; x++) {
      let venueCoordinates = venueLocation[x];
      if (autoScheduler) {
        venueCoordinates = venueLocation[x].venueDetails.venueLocation;
      }
      let distanceInMiles = await distance(teamCoordinates, venueCoordinates);
      if (minutes >= distanceInMiles) {
        finalArray.push(venueLocation[x]);
      }
    }
    return finalArray;
  } catch (error) {
    console.log(error);
    return [];
  }
}

async function getVenueScores({
  teamCoordinates, // two team coordinates object {homeTeam:[long,lat],awayTeam:[long,lat]}
  venueLocation, // single venueLocation location object  {location:{ coordinates:[long,lat]}}
}) {
  try {
    let venueCoordinates = venueLocation;
    let homeDistance = await distance(
      teamCoordinates.homeTeam,
      venueCoordinates
    );
    let awayDistance = await distance(
      teamCoordinates.awayTeam,
      venueCoordinates
    );
    let totalMiles = homeDistance + awayDistance;
    let greatestMiles = Math.max(homeDistance, awayDistance);
    // Values to Calculate
    // Total Miles = Team 1 miles to Venue + Team 2 miles to Venue
    // Greatest Miles = Greatest (Team 1 miles to Venue, Team 2 miles to Venue)
    // Distance Score Calculation
    // Distance Score = (Total Miles * .5) + (Greatest Miles * .7)
    // https://app.asana.com/0/1204892484853010/1205327073231222
    return totalMiles * 0.5 + greatestMiles * 0.7;
  } catch (error) {
    console.log(error);
    return 0;
  }
}

const distance = async (coor1, coor2) => {
  return calcGeodistanceLonLat(coor1, coor2.coordinates);
};

module.exports = {
  getNearestVenueByMinutesInTravel,
  getVenueScores,
};

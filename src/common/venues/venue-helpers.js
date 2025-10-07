const {
  makeLookupUnique,
  makeSimpleProject,
} = require("../helpers/mongo-utils");

function lookupVenueStages() {
  return makeLookupUnique("venues", "venueid", "_id", "venue", {
    pipeline: [
      {
        $project: makeSimpleProject(["venueName"]),
      },
    ],
  });
}

const venueDistanceStage = {
  $addFields: {
    distanceObj: {
      $function: {
        body: calcVenueDistance,
        args: ["$leftTeamDetail", "$rightTeamDetail", "$venue.venueLocation"],
        lang: "js",
      },
    },
  },
};

function calcVenueDistance(leftTeamDetail, rightTeamDetail, coor2) {
  const teamsData = [leftTeamDetail, rightTeamDetail];
  const distanceObj = {};
  for (let x = 0; x < 3; x++) {
    // Note that our coordinates field in the database has latitude and
    // longitude the wrong way round.
    let lat1, lat2, lon1, lon2;
    if (x === 2) {
      if (
        !teamsData[0] ||
        !teamsData[1] ||
        !teamsData[1].location ||
        !teamsData[0].location ||
        !teamsData[0].location.coordinates ||
        !teamsData[1].location.coordinates
      ) {
        distanceObj[x] = 0;
        continue;
      }
      lat1 = teamsData[0].location.coordinates[1];
      lon1 = teamsData[0].location.coordinates[0];
      lat2 = teamsData[1].location.coordinates[1];
      lon2 = teamsData[1].location.coordinates[0];
    } else {
      if (
        !teamsData[x] ||
        !coor2 ||
        !teamsData[x].location ||
        !teamsData[x].coordinates
      ) {
        distanceObj[x] = 0;
        continue;
      }
      lat1 = teamsData[x].location.coordinates[1];
      lon1 = teamsData[x].location.coordinates[0];
      lat2 = coor2.coordinates[1];
      lon2 = coor2.coordinates[0];
    }

    const earthRadiusMiles = 3956;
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
    distanceObj[x] = Math.round(earthRadiusMiles * c);
  }
  return distanceObj;
}

module.exports = {
  lookupVenueStages,
  venueDistanceStage,
};

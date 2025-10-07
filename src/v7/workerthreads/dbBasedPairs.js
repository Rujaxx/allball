const { workerData, parentPort } = require("worker_threads");

const { calcGeodistanceLonLat } = require("../../common/helpers/geodistance");
const {
  makeDivisionDescriptor,
} = require("../../common/modules/game/gameScheduling");

const teams = JSON.parse(workerData.teams);
const gamesdata = JSON.parse(workerData.games);
const opponents = JSON.parse(workerData.opponents);
const weightage = { city: 70, org: 80, matchup: 100, nearteam: 30 };
const eventId = JSON.parse(workerData.eventId);
const gamesrestrictions = JSON.parse(workerData.gamesrestrictions);
let objcount = {};
let final = [];
let minimumGamesPerTeam = workerData.minNumberOfGamesPerTeam;
//63479df854a176a2e06b73f8
async function execute(
  avoidMatch,
  teams,
  gamesdata,
  objcount,
  final,
  minimumGamesPerTeam,
  opponents,
  weightage,
  eventId,
  gamesrestrictions
) {
  return new Promise((resolve) => {
    let divisionBasedTeams = teams;
    const matchupData = avoidMatch;
    let ct = 0;
    if (divisionBasedTeams.length > 0) {
      for (let eachDivision of divisionBasedTeams) {
        // console.log('eachDivision.teams.length',eachDivision.teams.length);
        // if(eachDivision._id.toString()== '63479df854a176a2e06b73f8'){
        if (eachDivision.teams.length >= 2) {
          let teams = eachDivision;
          let matchup = [];
          let games = [];
          if (matchupData.length > 0) {
            matchup = Object.values(matchupData).filter((el) => {
              if (
                el.division.toString() == teams.teams[0].division.toString()
              ) {
                return el;
              }
            });
          }

          if (
            opponents &&
            opponents.sameCity &&
            opponents.sameOrganization &&
            opponents.closestDistance
          ) {
            pairByshortestDistance(
              teams.teams,
              matchup,
              weightage,
              objcount,
              opponents,
              final,
              minimumGamesPerTeam,
              eventId
            );
          } else {
            pairUp(
              teams.teams,
              matchup,
              weightage,
              objcount,
              opponents,
              final,
              minimumGamesPerTeam,
              eventId
            );
          }

          let specificrestriction = [];
          if (gamesrestrictions.length > 0) {
            specificrestriction = Object.values(gamesrestrictions).filter(
              (el) => {
                if (
                  el.division.toString() == teams.teams[0].division.toString()
                ) {
                  return el;
                }
              }
            );
            if (minimumGamesPerTeam <= specificrestriction[0].gamesCount) {
              // console.log('specificrestriction',specificrestriction);
              createSpecificGamesBetweenTwoTeams(specificrestriction, final);
            }
          }
        }

        // }
        ct++;
      }
    }
    if (gamesdata.length > 0) {
      removeSchedulePairs(gamesdata, final);
    }

    if (ct == divisionBasedTeams.length) {
      resolve(final);
    }
  });
}

function getFinalTeamsCount(a, b, final) {
  let obj = {};
  let teamsArray = [];
  let teamA = a;
  let teamB = b;
  let counter = 0;
  for (let x = 0; x < final.length; x++) {
    if (
      (final[x].teams[0].toString() == teamA.toString() &&
        teamB.toString() == final[x].teams[1].toString()) ||
      (final[x].teams[0].toString() == teamB.toString() &&
        teamA.toString() == final[x].teams[1].toString())
    ) {
      counter++;
      let keys = teamA + " " + teamB;
      if (obj.hasOwnProperty(keys)) {
        obj[teamA + " " + teamB] = counter;
      } else {
        obj[teamB + " " + teamA] = counter;
      }
      if (counter == 1) {
        teamsArray.push(final[x]);
      }
    }
  }
  return { obj: obj, teamsArray: teamsArray };
}
function createSpecificGamesBetweenTwoTeams(specificrestriction, final) {
  let obj = {};
  let gamesSpecificTeams = specificrestriction[0].teams;
  for (let x = 0; x < gamesSpecificTeams.length; x++) {
    for (let y = 0; y < gamesSpecificTeams.length; y++) {
      if (
        gamesSpecificTeams[x].toString() != gamesSpecificTeams[y].toString()
      ) {
        let firstcombination =
          gamesSpecificTeams[x] + " " + gamesSpecificTeams[y];
        let secondcombination =
          gamesSpecificTeams[y] + " " + gamesSpecificTeams[x];
        if (
          !obj.hasOwnProperty(firstcombination) &&
          !obj.hasOwnProperty(secondcombination)
        ) {
          obj[firstcombination] = 1;
          obj[secondcombination] = 1;
          let pairCount = getFinalTeamsCount(
            gamesSpecificTeams[x],
            gamesSpecificTeams[y],
            final
          );
          let combination = "";
          if (pairCount.obj[secondcombination] != null) {
            combination = secondcombination;
          } else {
            combination = firstcombination;
          }
          if (pairCount.obj[combination] < specificrestriction[0].gamesCount) {
            let loopItereates =
              specificrestriction[0].gamesCount - pairCount.obj[combination];
            for (let z = 0; z < loopItereates; z++) {
              let divName = pairCount.teamsArray[0].name.split(":");
              let pairsname = divName[1].split("vs");
              if (z % 2 == 0) {
                pairCount.teamsArray[0].name =
                  divName[0] +
                  ": " +
                  pairsname[1].replace(/\s/g, "") +
                  " vs " +
                  pairsname[0].replace(/\s/g, "");
              } else {
                pairCount.teamsArray[0].name =
                  divName[0] +
                  ": " +
                  pairsname[0].replace(/\s/g, "") +
                  " vs " +
                  pairsname[1].replace(/\s/g, "");
              }
              final.push(pairCount.teamsArray[0]);
            }
          }
        }
      }
    }
  }
}

function filterelements(teams, matchups, eachteam, weightage, opponents) {
  let arr = [];
  for (let team of teams) {
    if (matchups.length > 0) {
      let avoidMatchCheck = false;
      for (let t of matchups) {
        const matchupTeams = Object.values(t.teams);
        if (
          matchupTeams.includes(team._id.toString()) == true &&
          matchupTeams.includes(eachteam._id.toString()) == true
        ) {
          avoidMatchCheck = true;
        }
      }
      if (avoidMatchCheck) {
        // should not pairup match with matchup restrictions teams
        continue;
      }
    }
    let check = "";
    if (opponents) {
      if (!opponents.sameCity && !opponents.sameOrganization) {
        if (weightage.org > weightage.city) {
          check =
            eachteam._id.toString() != team._id.toString() &&
            eachteam.localSchoolName != team.localSchoolName;
        } else if (weightage.city > weightage.org) {
          check =
            eachteam._id.toString() != team._id.toString() &&
            eachteam.address.city != team.address.city;
        } else {
          check =
            eachteam._id.toString() != team._id.toString() &&
            eachteam.localSchoolName != team.localSchoolName &&
            eachteam.address.city != team.address.city;
        }
      } else if (opponents.sameCity && opponents.sameOrganization) {
        check = eachteam._id.toString() != team._id.toString();
      } else if (!opponents.sameOrganization && opponents.sameCity) {
        check =
          eachteam._id.toString() != team._id.toString() &&
          eachteam.localSchoolName != team.localSchoolName;
      } else if (!opponents.sameCity && opponents.sameOrganization) {
        check =
          eachteam._id.toString() != team._id.toString() &&
          eachteam.address.city != team.address.city;
      } else {
        check = eachteam._id.toString() != team._id.toString();
      }
    } else {
      check = eachteam._id.toString() != team._id.toString();
    }
    if (check) {
      arr.push(team);
    }
  }
  return arr;
}

function pairUp(
  teams,
  matchups,
  weightage,
  objcount,
  opponents,
  final,
  minimumGamesPerTeam,
  eventId
) {
  for (let eachteam of teams) {
    let filterarray = filterelements(
      teams,
      matchups,
      eachteam,
      weightage,
      opponents
    );
    if (filterarray.length > 0) {
      objcount[eachteam._id.toString()] =
        objcount[eachteam._id.toString()] || 0;
      let it = 0;
      while (objcount[eachteam._id.toString()] < minimumGamesPerTeam) {
        if (typeof filterarray[it] != "undefined") {
          const divName =
            makeDivisionDescriptor(eachteam.divisionDetail) + ": ";
          let obj = {
            type: "MATCH",
            name: divName + eachteam.abbr + " vs " + filterarray[it].abbr,
            // distance: (distance(eachteam, filterarray[it])/1000).toFixed(1),
            division: eachteam.divisionDetail._id,
            teams: [eachteam._id, filterarray[it]._id],
            is_scheduled: false,
            eventid: eventId,
          };
          objcount[eachteam._id] = (objcount[eachteam._id] || 0) + 1;
          objcount[filterarray[it]._id] =
            (objcount[filterarray[it]._id] || 0) + 1;
          final.push(obj);
          it++;
        } else {
          it = 0;
        }
      }
    }
  }
}
function distance(coor1, coor2) {
  return calcGeodistanceLonLat(coor1.coordinates, coor2.coordinates);
}

let sortByDistance = (point, coordinates) => {
  return coordinates.sort(function (a, b) {
    return distance(a, point) - distance(b, point);
  });
};

function pairByshortestDistance(
  teams,
  matchups,
  weightage,
  objcount,
  opponents,
  final,
  minimumGamesPerTeam,
  eventId
) {
  let newArray = [...teams];
  for (let eachteam of teams) {
    let filterArrayByAsc = sortByDistance(eachteam, newArray);
    let filterarray = filterelements(
      filterArrayByAsc,
      matchups,
      eachteam,
      weightage,
      opponents
    );
    if (filterarray.length > 0) {
      objcount[eachteam._id] = objcount[eachteam._id] || 0;
      let it = 0;
      while (objcount[eachteam._id.toString()] < minimumGamesPerTeam) {
        if (typeof filterarray[it] != "undefined") {
          const divName =
            makeDivisionDescriptor(eachteam.divisionDetail) + ": ";
          let obj = {
            type: "MATCH",
            name: divName + eachteam.abbr + " vs " + filterarray[it].abbr,
            division: eachteam.divisionDetail._id,
            teams: [eachteam._id, filterarray[it]._id],
            is_scheduled: false,
            eventid: eventId,
          };
          objcount[eachteam._id] = (objcount[eachteam._id] || 0) + 1;
          objcount[filterarray[it]._id] =
            (objcount[filterarray[it]._id] || 0) + 1;
          final.push(obj);
          it++;
        } else {
          it = 0;
        }
      }
    }
  }
}
// filter now pairs on the basis of division id and shceduled games
async function removeSchedulePairs(gamesdata, finals) {
  let scheduleCountObj = await getScheduledCount(gamesdata);
  for (let schObj in scheduleCountObj) {
    let schobjsplit = schObj.split(" ");
    let teamA = schobjsplit[0];
    let teamB = schobjsplit[1];
    let pairedCount = scheduleCountObj[teamA + " " + teamB];
    let ct = 1;
    for (let x = finals.length - 1; x >= 0; x--) {
      if (
        (finals[x].teams[0].toString() == teamA.toString() &&
          teamB.toString() == finals[x].teams[1].toString()) ||
        (finals[x].teams[0].toString() == teamB.toString() &&
          teamA.toString() == finals[x].teams[1].toString())
      ) {
        if (ct <= pairedCount) {
          finals.splice(x, 1);
          ct++;
        }
      }
    }
  }
  return final;
}

async function getScheduledCount(games) {
  let obj = {};
  for (let game of games) {
    let teamA = game.teams[0].teamid;
    let teamB = game.teams[1].teamid;
    let counter = 0;
    for (let x = 0; x < games.length; x++) {
      if (
        (games[x].teams[0].teamid.toString() == teamA.toString() &&
          teamB.toString() == games[x].teams[1].teamid.toString()) ||
        (games[x].teams[0].teamid.toString() == teamB.toString() &&
          teamA.toString() == games[x].teams[1].teamid.toString())
      ) {
        counter++;
        let keys = teamA + " " + teamB;
        if (obj.hasOwnProperty(keys)) {
          obj[teamA + " " + teamB] = counter;
        } else {
          obj[teamB + " " + teamA] = counter;
        }
      }
    }
  }
  return obj;
}

execute(
  JSON.parse(workerData.avoidMatch),
  teams,
  gamesdata,
  objcount,
  final,
  minimumGamesPerTeam,
  opponents,
  weightage,
  eventId,
  gamesrestrictions
).then((result) => parentPort.postMessage(result));
console.log("objcount ", objcount);

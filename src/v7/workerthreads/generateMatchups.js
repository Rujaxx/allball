/* eslint-disable no-console */
/* eslint-disable no-prototype-builtins */
const { workerData, parentPort } = require("worker_threads");
const moment = require("moment");
const { v4: uuidV4 } = require("uuid");

const { calcGeodistanceLonLat } = require("../../common/helpers/geodistance");
const {
  makeDivisionDescriptor,
  makePairName,
} = require("../../common/modules/game/gamePairNames");

const teams = JSON.parse(workerData.teams);
const gamesData = JSON.parse(workerData.games);
const opponents = JSON.parse(workerData.opponents);
const venueRestrictions = JSON.parse(workerData.venueRestrictions);
const weightage = {
  sameCityOn: opponents.sameCityW,
  sameOrganizationOn: opponents.sameOrgW,
  closestDistanceOn: opponents.teamclosestW,
};

const gamesRestrictions = JSON.parse(workerData.gamesrestrictions);
const dateTimeRestrictionsData = JSON.parse(workerData.dateTime);

let objcount = new Map();
const pairedWith = {};
const teamcombos = {};
const homeCounts = new Map();
const scheduledTeamPairs = {};
let final = JSON.parse(workerData.customPairs);
let minimumGamesPerTeam = workerData.minNumberOfGamesPerTeam;
const query = workerData.query;
if (gamesData.length > 0 && final.length > 0) {
  gamesData.forEach((game) => {
    if (!game.isPlaceholder) {
      const teamCombo = game.teams[0].teamid + game.teams[1].teamid;
      scheduledTeamPairs[teamCombo] = teamCombo;
    }
    if (!game.isPlaceholder) {
      teamcombos[game.teams[0].teamid + game.teams[1].teamid] = teamcombos[
        game.teams[0].teamid + game.teams[1].teamid
      ]
        ? teamcombos[game.teams[0].teamid + game.teams[1].teamid] + 1
        : 1;
      if (!homeCounts.get(game.teams[0].teamid)) {
        homeCounts.set(game.teams[0].teamid, 0);
      }
      homeCounts.set(
        game.teams[0].teamid,
        homeCounts.get(game.teams[0].teamid + 1)
      );
    }
  });
}

async function execute(
  avoidMatch,
  teams,
  gamesData,
  objcount,
  final,
  minimumGamesPerTeam,
  opponents,
  weightage,
  gamesRestrictions,
  dateTimeRestrictionsData,
  venueRestrictions
) {
  let divisionBasedTeams = teams;
  const matchupData = avoidMatch;
  let maxWeightage = Object.entries(weightage).reduce(
    (max, entry) => (entry[1] >= max[1] ? entry : max),
    [0, -Infinity]
  );
  if (divisionBasedTeams.length > 0) {
    let teamCount = 0;
    for (let eachDivisionTeam of divisionBasedTeams) {
      eachDivisionTeam.teams.sort((a, b) => {
        return a.registeredName
          .toLowerCase()
          .localeCompare(b.registeredName.toLowerCase());
      });
      if (eachDivisionTeam.teams.length >= 2) {
        // find out if matchup restriction is applied to iterate division id
        let matchup = [];
        if (matchupData.length > 0) {
          matchup = filterCustomRuleByDivisionId(
            matchupData,
            eachDivisionTeam._id.toString()
          );
        }

        // find out if game restriction is applied to iterate division id
        let minMaxObj = {};
        if (gamesRestrictions.length > 0) {
          let gamesSpecificrestriction = filterCustomRuleByDivisionId(
            gamesRestrictions,
            eachDivisionTeam._id.toString()
          );
          gamesSpecificrestriction.forEach((element) => {
            if (element) {
              element.teams.forEach((iterateTeams) => {
                minMaxObj[iterateTeams] = {
                  min: element.gamesCountMin,
                  max: element.gamesCountMax,
                };
              });
            }
          });
        }

        // find out if availability restriction is applied to iterate division id
        let dateTimeRestrictions = [];
        if (dateTimeRestrictionsData.length > 0) {
          dateTimeRestrictions = filterCustomRuleByDivisionId(
            dateTimeRestrictionsData,
            eachDivisionTeam._id.toString()
          );
        }

        // find out if venueCourtRestrictions restriction is applied to iterate division id
        let venueCourtRestrictions = [];
        if (venueRestrictions.length > 0) {
          venueCourtRestrictions = filterCustomRuleByDivisionId(
            venueRestrictions,
            eachDivisionTeam._id.toString()
          );
        }

        if (
          opponents.shortestOrFurthest &&
          opponents.shortestOrFurthest != "none"
        ) {
          await pairByshortestDistance(
            eachDivisionTeam.teams,
            matchup,
            weightage,
            objcount,
            opponents,
            final,
            minimumGamesPerTeam,
            minMaxObj,
            maxWeightage,
            dateTimeRestrictions,
            venueCourtRestrictions
          );
        } else {
          await pairUp(
            eachDivisionTeam.teams,
            matchup,
            weightage,
            objcount,
            opponents,
            final,
            minimumGamesPerTeam,
            minMaxObj,
            maxWeightage,
            dateTimeRestrictions,
            venueCourtRestrictions
          );
        }
      }

      teamCount++;
    }
    if (query.team && final.length > 0) {
      final = final.filter((matchup) => {
        return (
          matchup.teams[0]._id == query.team ||
          matchup.teams[1]._id == query.team
        );
      });
    }
    if (query.coachId && final.length > 0) {
      final = final.filter((matchup) => {
        return (
          matchup.teams[0].coachId == query.coachId ||
          matchup.teams[1].coachId == query.coachId
        );
      });
    }

    if (teamCount == divisionBasedTeams.length) {
      if (gamesData.length > 0 && final.length > 0) {
        gamesData.forEach((game) => {
          if (!game.isPlaceholder) {
            const teamCombo = game.teams[0].teamid + game.teams[1].teamid;
            scheduledTeamPairs[teamCombo] = teamCombo;
          }
          if (!game.isPlaceholder && !game.isMoved) {
            teamcombos[game.teams[0].teamid + game.teams[1].teamid] =
              teamcombos[game.teams[0].teamid + game.teams[1].teamid]
                ? teamcombos[game.teams[0].teamid + game.teams[1].teamid] + 1
                : 1;
            if (!homeCounts.get(game.teams[0].teamid)) {
              homeCounts.set(game.teams[0].teamid, 0);
            }
            homeCounts.set(
              game.teams[0].teamid,
              homeCounts.get(game.teams[0].teamid + 1)
            );
          }
        });
        // to remove pairs that are already scheduled
        final = final.filter((game) => {
          if (teamcombos[game.teams[0]._id + game.teams[1]._id]) {
            teamcombos[game.teams[0]._id + game.teams[1]._id] =
              teamcombos[game.teams[0]._id + game.teams[1]._id] - 1;
            return false;
          }
          return true;
        });
      }
      if (Array.isArray(final) && final.length > 0) {
        final = getArrayOfUniqueMatchups(final, [], {}, {}, scheduledTeamPairs);
      }
      if (query.gamecount && final.length > 0) {
        const teamGotCount = {};
        final = final.filter((matchup) => {
          teamGotCount[matchup.teams[0]._id] =
            teamGotCount[matchup.teams[0]._id] ?? 1;
          teamGotCount[matchup.teams[1]._id] =
            teamGotCount[matchup.teams[1]._id] ?? 1;
          if (
            (matchup.teams[0].schedulecount < query.gamecount ||
              matchup.teams[1].schedulecount < query.gamecount) &&
            teamGotCount[matchup.teams[0]._id] <= query.gamecount &&
            teamGotCount[matchup.teams[1]._id] <= query.gamecount
          ) {
            teamGotCount[matchup.teams[0]._id] =
              teamGotCount[matchup.teams[0]._id] + 1;
            teamGotCount[matchup.teams[1]._id] =
              teamGotCount[matchup.teams[1]._id] + 1;
            return true;
          }
        });
      }
      return final;
    }
  } else {
    return [];
  }
}

function getArrayOfUniqueMatchups(
  inputMatchups,
  outputArr = [],
  countTeamMatchups = {},
  trackTeamMatchups = {},
  scheduledTeamPairs = {}
) {
  const residue = [];
  // sort them based on games on grid ascending
  inputMatchups.sort((a, b) => {
    const teama0 = a.teams[0];
    const teama1 = a.teams[1];
    const teamb0 = b.teams[0];
    const teamb1 = b.teams[1];
    if (!countTeamMatchups[teama0._id]) {
      countTeamMatchups[teama0._id] = teama0.schedulecount + 1;
    }
    if (!countTeamMatchups[teama1._id]) {
      countTeamMatchups[teama1._id] = teama1.schedulecount + 1;
    }
    if (!countTeamMatchups[teamb0._id]) {
      countTeamMatchups[teamb0._id] = teamb0.schedulecount + 1;
    }
    if (!countTeamMatchups[teamb1._id]) {
      countTeamMatchups[teamb1._id] = teamb1.schedulecount + 1;
    }
    const teama0perc =
      countTeamMatchups[teama0._id] / teama0.minimumGamePerteam;
    const teama1perc =
      countTeamMatchups[teama1._id] / teama1.minimumGamePerteam;
    const teamb0perc =
      countTeamMatchups[teamb0._id] / teamb0.minimumGamePerteam;
    const teamb1perc =
      countTeamMatchups[teamb1._id] / teamb1.minimumGamePerteam;
    a.matchupPerc = teama0perc + teama1perc;
    b.matchupPerc = teamb0perc + teamb1perc;
    const pair1 = teama0._id + teama1._id;
    const pair2 = teamb0._id + teamb1._id;
    if (a.matchupPerc == b.matchupPerc) {
      let minNameA = teama0.name.toLowerCase();
      let maxNameA = teama1.name.toLowerCase();
      let minNameB = teamb0.name.toLowerCase();
      let maxNameB = teamb1.name.toLowerCase();
      if (minNameA > maxNameA) {
        minNameA = teama1.name.toLowerCase();
        maxNameA = teama0.name.toLowerCase();
      }
      if (minNameB > maxNameB) {
        minNameB = teamb1.name.toLowerCase();
        maxNameB = teama0.name.toLowerCase();
      }
      // if both pairs present then try to sort with name
      if (scheduledTeamPairs[pair1] && scheduledTeamPairs[pair2]) {
        delete scheduledTeamPairs[pair1];
        delete scheduledTeamPairs[pair2];
        return (
          minNameA.localeCompare(minNameB) && maxNameA.localeCompare(maxNameB)
        );
      }
      // if both pair1 present then descend
      if (scheduledTeamPairs[pair1]) {
        delete scheduledTeamPairs[pair1];
        return 1;
      }
      // if both pair2 present then ascend
      if (scheduledTeamPairs[pair2]) {
        delete scheduledTeamPairs[pair2];
        return -1;
      }
      return (
        minNameA.localeCompare(minNameB) && maxNameA.localeCompare(maxNameB)
      );
    }

    return a.matchupPerc - b.matchupPerc;
  });
  const roundPerc = inputMatchups.length ? inputMatchups[0].matchupPerc : 0;
  let flag = 0;
  for (let matchup of inputMatchups) {
    // check if pair of either matchup is already created
    if (
      !trackTeamMatchups[matchup.teams[0]._id] &&
      !trackTeamMatchups[matchup.teams[1]._id] &&
      matchup.matchupPerc <= roundPerc
    ) {
      flag++;
      // const teamAPerc =
      //   countTeamMatchups[matchup.teams[0]._id] /
      //   matchup.teams[0].minimumGamePerteam;
      // const teamBPerc =
      //   countTeamMatchups[matchup.teams[1]._id] /
      //   matchup.teams[1].minimumGamePerteam;
      countTeamMatchups[matchup.teams[0]._id] = countTeamMatchups[
        matchup.teams[0]._id
      ]
        ? countTeamMatchups[matchup.teams[0]._id] + 1
        : matchup.teams[0].schedulecount + 1;
      countTeamMatchups[matchup.teams[1]._id] = countTeamMatchups[
        matchup.teams[1]._id
      ]
        ? countTeamMatchups[matchup.teams[1]._id] + 1
        : matchup.teams[1].schedulecount + 1;
      trackTeamMatchups[matchup.teams[0]._id] = matchup.teams[0]._id;
      trackTeamMatchups[matchup.teams[1]._id] = matchup.teams[1]._id;
      // const divAbbr = matchup.name.split(":")[0];
      // matchup.name =
      //   divAbbr +
      //   ":" +
      //   teamAPerc.toFixed(2) +
      //   matchup.teams[0].name +
      //   " vs " +
      //   teamBPerc.toFixed(2) +
      //   matchup.teams[1].name;
      outputArr.push(matchup);
    } else {
      residue.push(matchup);
    }
  }

  if (residue.length <= 1) {
    return [...outputArr, ...residue];
  }
  trackTeamMatchups = {};
  if (flag > 0) {
    const last = outputArr[outputArr.length - 1];
    trackTeamMatchups[last.teams[0]._id] = last.teams[0]._id;
    trackTeamMatchups[last.teams[1]._id] = last.teams[1]._id;
  }

  return getArrayOfUniqueMatchups(
    residue,
    outputArr,
    countTeamMatchups,
    trackTeamMatchups,
    scheduledTeamPairs
  );
}
function filterCustomRuleByDivisionId(customRule, divisionIds) {
  return Object.values(customRule).filter((el) => {
    if (el.hasOwnProperty("divisionIds") && el.divisionIds.length > 0) {
      if (el.divisionIds.includes(divisionIds.toString())) {
        return el;
      }
    } else {
      if (el.division.toString() == divisionIds.toString()) {
        return el;
      }
    }
  });
}

// this function checks if matchup custom rule is applied on the teams  and return true or false, true means no need to make pairs
function checkIfPairsCanMakeByMatchUp(
  matchupAboveTeamIds,
  matchupBelowTeamIds,
  teamA,
  teamB
) {
  let teamNotFoundCounter = 0;
  let teamFoundCounter = 0;
  matchupAboveTeamIds.includes(teamA)
    ? teamFoundCounter++
    : teamNotFoundCounter++;
  matchupBelowTeamIds.includes(teamA)
    ? teamFoundCounter++
    : teamNotFoundCounter++;
  matchupAboveTeamIds.includes(teamB)
    ? teamFoundCounter++
    : teamNotFoundCounter++;
  matchupBelowTeamIds.includes(teamB)
    ? teamFoundCounter++
    : teamNotFoundCounter++;
  // we can not allow to make pairs between two teams
  // when both home team and opponent teams  match the teams id in custom Macthup restriction
  if (
    (teamFoundCounter == 1 && teamNotFoundCounter == 3) ||
    (teamFoundCounter == 0 && teamNotFoundCounter == 4)
  ) {
    return false;
  } else {
    if (
      matchupAboveTeamIds.includes(teamA) &&
      matchupAboveTeamIds.includes(teamB)
    ) {
      return false;
    } else if (
      matchupBelowTeamIds.includes(teamA) &&
      matchupBelowTeamIds.includes(teamB)
    ) {
      return false;
    } else {
      return true; // true means pairs can not be formed because they conflict according to matchups
    }
  }
}

// check both start and endtime of one team into another
function checkIfPairsCanMakeByAvailability(
  teamOneAvailabilty,
  teamTwoAvaialbility
) {
  for (let x = 1; x < 7; x++) {
    let teamOneStartTime =
      teamOneAvailabilty[0].standardAvailability[x].startTime;
    let teamOneEndTime = teamOneAvailabilty[0].standardAvailability[x].endTime;
    let teamTwoStartTime =
      teamTwoAvaialbility[0].standardAvailability[x].startTime;
    let teamTwoEndTime = teamTwoAvaialbility[0].standardAvailability[x].endTime;

    // check if team one start time is before then team two start time
    if (
      moment(teamOneStartTime, "HH:mm a").isSame(
        moment(teamTwoStartTime, "HH:mm a")
      )
    ) {
      return true;
    } else {
      if (
        moment(teamOneStartTime, "HH:mm a").isBetween(
          moment(teamTwoStartTime, "HH:mm a"),
          moment(teamTwoEndTime, "HH:mm a")
        ) ||
        moment(teamTwoStartTime, "HH:mm a").isBetween(
          moment(teamOneStartTime, "HH:mm a"),
          moment(teamOneEndTime, "HH:mm a")
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

function filterelements(
  teams,
  matchups,
  eachteam,
  opponents,
  maxWeightage,
  dateTimeRestrictions,
  venueCourtRestrictions
) {
  let allRestrictionPassedTeamsArray = [];
  let matchedIds = {};
  let venueMatchedIds = {};
  for (let team of teams) {
    if (team._id.toString() == eachteam._id.toString()) {
      continue;
    }

    if (team.poolId.toString() !== eachteam.poolId.toString()) {
      continue;
    }

    // check if matchup restriction is added
    if (matchups.length > 0) {
      // true means match up conditoned passed so we can not make match between teams
      let isMatchupRestrictionPassed = checkMatchupConditionsBetweenTeams(
        matchups,
        team,
        eachteam
      );
      if (isMatchupRestrictionPassed) {
        // should not pairup match with matchup restrictions teams
        continue;
      }
    }

    // check availability custom restriction
    // if two pair team can fomred only once they have atleast one day common
    if (dateTimeRestrictions.length > 0) {
      let isAvailablilityMatched = checkTeamsAvailability(
        dateTimeRestrictions,
        eachteam,
        team,
        matchedIds
      );
      if (isAvailablilityMatched) {
        continue;
      }
    }

    // check custom venue and court restriction between teams
    if (venueCourtRestrictions.length > 0) {
      let isVenueRestrictionPassed = checkVenueRestrictionBetweenTeams(
        venueMatchedIds,
        eachteam,
        team,
        venueCourtRestrictions
      );
      // true means match up conditoned passed so we can not make match between teams
      if (isVenueRestrictionPassed) {
        continue;
      }
    }

    // check all default restriction of event between teams
    // here all filtered array is getting returned to make pairs with other team
    allRestrictionPassedTeamsArray.push(
      ...checkDefaultRestrictions(opponents, team, eachteam, maxWeightage)
    );
  }

  return allRestrictionPassedTeamsArray;
}

function checkClubSchoolName(eachteam, team) {
  let isEachteamLocalSchoolName = eachteam?.localSchoolName
    ? eachteam?.localSchoolName
    : "";
  let isTeamLocalSchoolName = team?.localSchoolName
    ? team?.localSchoolName
    : "";

  if (eachteam._id.toString() != team._id.toString()) {
    return !(
      isEachteamLocalSchoolName &&
      isTeamLocalSchoolName &&
      isEachteamLocalSchoolName == isTeamLocalSchoolName
    );
  } else {
    return false;
  }
}

function intersect(a, b) {
  return a.filter(Set.prototype.has, new Set(b));
}

function filterByTeamCount(anotherTeam, objcount, minMaxObj) {
  if (objcount.has(anotherTeam._id.toString())) {
    if (minMaxObj.hasOwnProperty(anotherTeam._id.toString())) {
      let max = minMaxObj[anotherTeam._id.toString()].max;
      if (max == 0 || objcount.get(anotherTeam._id.toString()) < max) {
        return true;
      }
    } else {
      return true;
    }
  } else {
    return true;
  }
}

function findleastTeamCountFromOpponentsToMakePair(
  opponentArray,
  objcount,
  eachteam
) {
  if (objcount.size > 0) {
    let getFilteredKeys = {};
    let newArray = [];
    for (const opponentTeam of opponentArray) {
      if (!pairedWith[eachteam._id][eachteam._id]) {
        newArray.push(opponentTeam);
      }
    }
    if (newArray.length === 0) {
      newArray = opponentArray;
    }
    for (const opponentTeam of newArray) {
      //check if team id has already made pairs and have count in objcount
      if (objcount.has(opponentTeam._id.toString())) {
        getFilteredKeys[opponentTeam._id] = objcount.get(opponentTeam._id);
      } else {
        // else it means no pairs of team made yet, send this team to make pair
        return opponentTeam;
      }
    }
    if (Object.keys(getFilteredKeys).length > 0) {
      return findMin(newArray, objcount);
    } else {
      return newArray[0];
    }
  } else {
    return opponentArray[0];
  }
}

/** Sorts opponentArray based on the percentage of matchups made for each team.
Prioritizes teams with **lower percentages** of minimum games played (minimumGamePerteam), 
and then **higher percentages** of maximum games that can be played (maximumGamePerteam),
and finally sorts by minimum games required. **/

function findMin(opponentArray, objcount) {
  const sortedArry = opponentArray
    .map((team) => {
      // percentage matchups made / minimumGamePerteam (registeredGames of team)
      team.matchupPerc =
        objcount.get(team._id.toString()) / team.minimumGamePerteam;
      // percentage matchups made / maximumGamePerteam (max number of games added in custom game rule of team)
      team.maxMatchupPerc =
        objcount.get(team._id.toString()) / team.maximumGamePerteam;
      return team;
    })
    .sort((a, b) => {
      return (
        a.matchupPerc - b.matchupPerc ||
        a.maxMatchupPerc - b.maxMatchupPerc ||
        a.minimumGamePerteam - b.minimumGamePerteam
      );
    });
  // console.log(sortedArry.map(x => {return { name : x.registeredName, min:x.minimumGamePerteam ,matchupPerc : x.matchupPerc,maxMatchupPerc: x.maxMatchupPerc,}}))
  return sortedArry[0];
}

// this function helps to find out minimum and maximum number games pairs to make
// it first check registered value of team at time of registration alongwith  custom game number
let getGameTier = async (eachteam, minimumGamesPerTeam, minMaxObj) => {
  let gameTier = 0;
  // --- OLD ---
  // if (
  //   eachteam.hasOwnProperty("minimumGamePerteam") &&
  //   eachteam.minimumGamePerteam
  // ) {
  //   gameTier = eachteam.minimumGamePerteam;
  // } else {
  //   // get old value when we do not have new key added in team registration
  //   gameTier = minimumGamesPerTeam;
  // }
  // ---

  // Compare the minimum number of games the team requested to the total
  // number of other teams in the division (passed in as "minimumGamePerTeam" prop)
  // and return the larger of the two values as the target number of matches to find
  if (
    eachteam.hasOwnProperty("minimumGamePerteam") &&
    Number.isInteger(eachteam.minimumGamePerteam) &&
    eachteam.minimumGamePerteam > minimumGamesPerTeam
  ) {
    gameTier = eachteam.minimumGamePerteam;
  } else {
    gameTier = minimumGamesPerTeam;
  }

  let gamecount = 0;
  let max = "";
  if (minMaxObj.hasOwnProperty(eachteam._id.toString())) {
    gamecount = minMaxObj[eachteam._id].min;
    if (
      minMaxObj[eachteam._id].max != 0 &&
      minMaxObj[eachteam._id].min < minMaxObj[eachteam._id].max
    ) {
      gamecount = minMaxObj[eachteam._id].max;
    }
    if (minMaxObj[eachteam._id].max == 0) {
      max = "max";
    } else {
      max = minMaxObj[eachteam._id].max;
    }
  }

  return { gameTier: gamecount ? gamecount : gameTier, max: max };
};

async function pairUp(
  teams,
  matchups,
  weightage,
  objcount,
  opponents,
  final,
  minimumGamesPerTeam,
  minMaxObj,
  maxWeightage,
  dateTimeRestrictions,
  venueCourtRestrictions
) {
  try {
    let homeTeam = {};
    teams = teams.map((team) => {
      if (minMaxObj[team._id.toString()]) {
        team.minimumGamePerteam = limitNumberWithinRange(
          team.minimumGamePerteam,
          minMaxObj[team._id.toString()].min,
          minMaxObj[team._id.toString()].max
        );
      }
      team.maximumGamePerteam =
        minMaxObj[team._id.toString()]?.max ?? team.minimumGamePerteam;
      if (!pairedWith[team._id.toString()]) {
        pairedWith[team._id.toString()] = {
          [team._id.toString()]: team._id.toString(),
        };
      }
      return team;
    });
    for (let eachteam of teams) {
      let filterarray = filterelements(
        teams.filter(
          (item) =>
            item._id.toString() !== eachteam._id.toString() &&
            item.poolId.toString() == eachteam.poolId.toString()
        ),
        matchups,
        eachteam,
        opponents,
        maxWeightage,
        dateTimeRestrictions,
        venueCourtRestrictions
      );
      if (filterarray.length > 0) {
        if (!objcount.has(eachteam._id.toString())) {
          objcount.set(eachteam._id.toString(), 0);
        }

        // --- OLD ---
        // let loopItereates = await getGameTier(
        //   eachteam,
        //   minimumGamesPerTeam,
        //   minMaxObj
        // );
        // ---

        // Ignore the passed in minimum games and instead iterate through
        // the list of teams - 1 (the number of other teams in the division)
        let loopItereates = await getGameTier(
          eachteam,
          teams.length - 1,
          minMaxObj
        );

        // --- OLD ---
        // eachteam["y"] = loopItereates.gameTier;
        // ---

        // The "y" value is used to show the number of games requested
        // instead of using the loop iterations, just pull this value from the team
        eachteam["y"] = eachteam.minimumGamePerteam;

        if (minMaxObj.hasOwnProperty(eachteam._id.toString())) {
          eachteam["y"] = minMaxObj[eachteam._id].min;
        }
        eachteam["yMax"] = loopItereates.max;
        while (
          objcount.get(eachteam._id.toString()) < eachteam.minimumGamePerteam
        ) {
          const divName =
            makeDivisionDescriptor(eachteam.divisionDetail) + ": ";
          let annotherPair = findleastTeamCountFromOpponentsToMakePair(
            filterarray,
            objcount,
            eachteam
          );
          if (annotherPair) {
            let gameTierAnotherTeam = await getGameTier(
              annotherPair,
              minimumGamesPerTeam,
              minMaxObj
            );
            // --- OLD ---
            // annotherPair["y"] = gameTierAnotherTeam.gameTier;
            // ---

            // The "y" value is used to show the number of games requested
            // instead of using the loop iterations, just pull this value from the team
            annotherPair["y"] = annotherPair.minimumGamePerteam;

            annotherPair["yMax"] = gameTierAnotherTeam.max;
            let currentTeam = {};
            if (homeTeam._id == eachteam._id) {
              currentTeam = { ...annotherPair };
              annotherPair = { ...homeTeam };
            } else {
              currentTeam = { ...eachteam };
            }
            const uid = uuidV4();
            let obj = {
              type: "MATCH",
              name:
                divName +
                (currentTeam.abbr
                  ? currentTeam.abbr
                  : currentTeam.registeredName) +
                " vs " +
                (annotherPair.abbr
                  ? annotherPair.abbr
                  : annotherPair.registeredName),
              division: currentTeam.divisionDetail,
              teams: [currentTeam, annotherPair],
              _id: uid,
              distanceBetweeenTeams: Math.round(
                distance(currentTeam.location, annotherPair.location)
              ),
              leftTeamPaidStatus: currentTeam.paid,
              rightTeamPaidStatus: annotherPair.paid,
              abbrDiv: makePairName(
                currentTeam.divisionDetail,
                annotherPair.divisionDetail
              ),
            };
            pairedWith[annotherPair._id][currentTeam._id] = currentTeam._id;
            pairedWith[currentTeam._id][annotherPair._id] = annotherPair._id;

            objcount.set(
              currentTeam._id,
              (objcount.get(currentTeam._id) || 0) + 1
            );
            objcount.set(
              annotherPair._id,
              (objcount.get(annotherPair._id) || 0) + 1
            );
            currentTeam.matchupPerc =
              objcount.get(currentTeam._id) / currentTeam.minimumGamePerteam;
            annotherPair.matchupPerc =
              objcount.get(annotherPair._id) / annotherPair.minimumGamePerteam;
            if (teamcombos[currentTeam._id + annotherPair._id]) {
              teamcombos[currentTeam._id + annotherPair._id] =
                teamcombos[currentTeam._id + annotherPair._id] - 1;
            } else {
              final.push(obj);
            }
            homeTeam = { ...currentTeam };
          } else {
            break;
          }
        }
      }
    }
  } catch (error) {
    console.log("error", error);
  }
}

function distance(coor1, coor2) {
  return calcGeodistanceLonLat(coor1.coordinates, coor2.coordinates);
}

let sortByDistanceAsc = (point, coordinates) => {
  return coordinates.sort(function (a, b) {
    return distance(a, point) - distance(b, point);
  });
};

let sortByDistanceDesc = (point, coordinates) => {
  return coordinates.sort(function (a, b) {
    return distance(b, point) - distance(a, point);
  });
};

let rotateArray = (arr, oldIndex, newIndex) => {
  if (newIndex >= arr.length) {
    let i = newIndex - arr.length + 1;
    while (i--) {
      arr.push(undefined);
    }
  }
  arr.splice(newIndex, 0, arr.splice(oldIndex, 1)[0]);
  return arr;
};

async function pairByshortestDistance(
  teams,
  matchups,
  weightage,
  objcount,
  opponents,
  final,
  minimumGamesPerTeam,
  minMaxObj,
  maxWeightage,
  dateTimeRestrictions,
  venueCourtRestrictions
) {
  try {
    let newArray = [...teams];
    for (let eachteam of teams) {
      let filterArrayBasedOnDistance = [];
      if (
        opponents.shortestOrFurthest &&
        opponents.shortestOrFurthest == "furthest"
      ) {
        filterArrayBasedOnDistance = sortByDistanceDesc(eachteam, newArray);
      } else {
        filterArrayBasedOnDistance = sortByDistanceAsc(eachteam, newArray);
      }

      let filterarray = filterelements(
        filterArrayBasedOnDistance,
        matchups,
        eachteam,
        opponents,
        maxWeightage,
        dateTimeRestrictions,
        venueCourtRestrictions
      );
      if (filterarray.length > 0) {
        if (!objcount.has(eachteam._id.toString())) {
          objcount.set(eachteam._id.toString(), 0);
        }

        // --- OLD ---
        // let loopItereates = await getGameTier(
        //   eachteam,
        //   minimumGamesPerTeam,
        //   minMaxObj
        // );
        // ---

        // Ignore the passed in minimum games and instead iterate through
        // the list of teams - 1 (the number of other teams in the division)
        let loopItereates = await getGameTier(
          eachteam,
          teams.length - 1,
          minMaxObj
        );

        // --- OLD ---
        // eachteam["y"] = loopItereates.gameTier;
        // ---

        // The "y" value is used to show the number of games requested
        // instead of using the loop iterations, just pull this value from the team
        eachteam["y"] = eachteam.minimumGamePerteam;

        if (minMaxObj.hasOwnProperty(eachteam._id.toString())) {
          eachteam["y"] = minMaxObj[eachteam._id].min;
        }
        eachteam["yMax"] = loopItereates.max;

        while (
          objcount.get(eachteam._id.toString()) < eachteam.minimumGamePerteam
        ) {
          let opponentTeam = {};
          let gameTierAnotherTeam = {};
          let canMakePair = filterByTeamCount(
            filterarray[0],
            objcount,
            minMaxObj
          );
          let anotherPair = filterarray[0];
          rotateArray(filterarray, 0, filterarray.length - 1);
          if (canMakePair) {
            gameTierAnotherTeam = await getGameTier(
              anotherPair,
              minimumGamesPerTeam,
              minMaxObj
            );
            opponentTeam = anotherPair;
          }

          if (
            Object.keys(opponentTeam).length != 0 &&
            opponentTeam.constructor === Object
          ) {
            const divName =
              makeDivisionDescriptor(eachteam.divisionDetail) + ": ";

            // --- OLD ---
            // opponentTeam["y"] = gameTierAnotherTeam.gameTier;
            // ---

            // The "y" value is used to show the number of games requested
            // instead of using the loop iterations, just pull this value from the team
            opponentTeam["y"] = opponentTeam.minimumGamePerteam;

            opponentTeam["yMax"] = gameTierAnotherTeam.max;
            const uid = uuidV4();
            let obj = {
              type: "MATCH",
              name:
                divName +
                (eachteam.abbr ? eachteam.abbr : eachteam.registeredName) +
                " vs " +
                (opponentTeam.abbr
                  ? opponentTeam.abbr
                  : opponentTeam.registeredName),
              division: eachteam.divisionDetail,
              teams: [eachteam, opponentTeam],
              _id: uid,
              distanceBetweeenTeams: Math.round(
                distance(eachteam.location, opponentTeam.location)
              ),
              leftTeamPaidStatus: eachteam.paid,
              rightTeamPaidStatus: opponentTeam.paid,
              abbrDiv: makePairName(
                eachteam.divisionDetail,
                opponentTeam.divisionDetail
              ),
            };
            final.push(obj);
            objcount.set(eachteam._id, (objcount.get(eachteam._id) || 0) + 1);
            objcount.set(
              opponentTeam._id,
              (objcount.get(opponentTeam._id) || 0) + 1
            );
          } else {
            break;
          }
        }
      }
    }
  } catch (error) {
    console.log("error", error);
  }
}

function checkMatchupConditionsBetweenTeams(matchups, team, eachteam) {
  // check if matchup restriction is added
  let avoidMatchCheck = false;
  for (const singleMatchup of matchups) {
    if (singleMatchup.restriction == "matchupsV2") {
      avoidMatchCheck = checkIfPairsCanMakeByMatchUp(
        singleMatchup.matchupAboveTeamIds,
        singleMatchup.matchupBelowTeamIds,
        team._id,
        eachteam._id
      );
      if (avoidMatchCheck) {
        return avoidMatchCheck;
      }
    } else {
      const matchupTeams = Object.values(singleMatchup.teams);
      if (
        matchupTeams.includes(team._id.toString()) &&
        matchupTeams.includes(eachteam._id.toString())
      ) {
        avoidMatchCheck = true;
      }
    }
  }
  return avoidMatchCheck;
}

function checkVenueRestrictionBetweenTeams(
  venueMatchedIds,
  eachteam,
  team,
  venueCourtRestrictions
) {
  let venueTeamContinue = false;
  let courtsIdForTeamA = [];
  let courtsIdForTeamB = [];
  if (
    !venueMatchedIds.hasOwnProperty(
      team._id.toString() + " " + eachteam._id.toString()
    ) ||
    !venueMatchedIds.hasOwnProperty(
      eachteam._id.toString() + " " + team._id.toString()
    )
  ) {
    for (const eachVenueRestriction of venueCourtRestrictions) {
      if (
        eachVenueRestriction.teams.includes(team._id.toString()) &&
        eachVenueRestriction.teams.includes(eachteam._id.toString())
      ) {
        courtsIdForTeamA.push(eachVenueRestriction.courtIds);
        courtsIdForTeamB.push(eachVenueRestriction.courtIds);
      } else {
        if (eachVenueRestriction.restriction == "venueV2") {
          // check new Venue Custom Rule
          if (eachVenueRestriction.teams.includes(team._id.toString())) {
            courtsIdForTeamA.push(eachVenueRestriction.courtIds);
          }
          if (eachVenueRestriction.teams.includes(eachteam._id.toString())) {
            courtsIdForTeamB.push(eachVenueRestriction.courtIds);
          }
        } else {
          // functionality to check for old venue restriction
          if (eachVenueRestriction.teams.includes(team._id.toString())) {
            courtsIdForTeamA.push(eachVenueRestriction.venue);
          }
          if (eachVenueRestriction.teams.includes(eachteam._id.toString())) {
            courtsIdForTeamB.push(eachVenueRestriction.venue);
          }
        }
      }
    }
  }
  if (courtsIdForTeamA.length == 1 && courtsIdForTeamB.length == 1) {
    let isCourtMatched = intersect(courtsIdForTeamA, courtsIdForTeamB);
    if (isCourtMatched.length < 1) {
      venueTeamContinue = true;
      venueMatchedIds[eachteam._id.toString() + " " + team._id.toString()] = 1;
    }
  }
  return venueTeamContinue;
}

function checkDefaultRestrictions(opponents, team, eachteam, maxWeightage) {
  let check = "";
  let arr = [];
  if (opponents) {
    if (
      opponents.sameCityOn !== null &&
      !opponents.sameOrganizationOn !== null &&
      !opponents.sameCityOn &&
      !opponents.sameOrganizationOn
    ) {
      // according to weightage need to check org only in this case ---both are no---
      if (maxWeightage[0] == "sameCityOn") {
        check =
          eachteam._id.toString() != team._id.toString() &&
          eachteam.address.city != team.address.city;
      } else if (maxWeightage[0] == "sameOrganizationOn") {
        // check if clubname and schoolname are same
        check = checkClubSchoolName(eachteam, team);
      } else {
        // both are blocked
        check =
          eachteam._id.toString() != team._id.toString() &&
          checkClubSchoolName(eachteam, team) &&
          eachteam.address.city != team.address.city;
      }
    } else if (
      opponents.sameCityOn !== null &&
      !opponents.sameOrganizationOn !== null &&
      opponents.sameCityOn &&
      opponents.sameOrganizationOn
    ) {
      //both are yes
      check = eachteam._id.toString() != team._id.toString();
    } else if (
      opponents.sameCityOn !== null &&
      !opponents.sameOrganizationOn !== null &&
      !opponents.sameOrganizationOn &&
      opponents.sameCityOn
    ) {
      // org is no but city is yes
      check =
        eachteam._id.toString() != team._id.toString() &&
        checkClubSchoolName(eachteam, team);
    } else if (
      opponents.sameCityOn !== null &&
      !opponents.sameOrganizationOn !== null &&
      !opponents.sameCityOn &&
      opponents.sameOrganizationOn
    ) {
      // city is no but org is yes
      check =
        eachteam._id.toString() != team._id.toString() &&
        eachteam.address.city != team.address.city;
    } else if (
      opponents.sameCityOn === null &&
      opponents.sameOrganizationOn !== null
    ) {
      if (opponents.sameOrganizationOn) {
        check = eachteam._id.toString() != team._id.toString();
      } else {
        check =
          eachteam._id.toString() != team._id.toString() &&
          eachteam.address.city != team.address.city;
      }
      // check here if we do not have local school name then we have to use zip code
    } else if (
      opponents.sameOrganizationOn === null &&
      opponents.sameCityOn !== null
    ) {
      if (opponents.sameCityOn) {
        check = eachteam._id.toString() != team._id.toString();
      } else {
        check =
          eachteam._id.toString() != team._id.toString() &&
          checkClubSchoolName(eachteam, team);
      }
    } else {
      check = eachteam._id.toString() != team._id.toString();
    }
  } else {
    check = eachteam._id.toString() != team._id.toString();
  }
  if (check) {
    arr.push(team);
  }
  return arr;
}

function checkTeamsAvailability(
  dateTimeRestrictions,
  eachteam,
  team,
  matchedIds
) {
  let availabilityTeamOne = [];
  let availabilityTeamTwo = [];
  let canMakePair = false;
  if (
    !matchedIds.hasOwnProperty(
      team._id.toString() + " " + eachteam._id.toString()
    ) ||
    !matchedIds.hasOwnProperty(
      eachteam._id.toString() + " " + team._id.toString()
    )
  ) {
    for (const dateTimecustomRule of dateTimeRestrictions) {
      if (dateTimecustomRule.restriction == "availabilityV2") {
        if (team._id.toString() != eachteam._id.toString()) {
          if (dateTimecustomRule.teams.includes(team._id.toString())) {
            availabilityTeamOne.push(dateTimecustomRule);
          }
          if (dateTimecustomRule.teams.includes(eachteam._id.toString())) {
            availabilityTeamTwo.push(dateTimecustomRule);
          }
        }
      }
    }
    if (availabilityTeamOne.length == 1 && availabilityTeamTwo.length == 1) {
      if (
        availabilityTeamOne[0].standardAvailability.length ==
        availabilityTeamTwo[0].standardAvailability.length
      ) {
        let isTrue = checkIfPairsCanMakeByAvailability(
          availabilityTeamOne,
          availabilityTeamTwo
        );
        if (isTrue) {
          matchedIds[eachteam._id.toString() + " " + team._id.toString()] = 1;
        } else {
          canMakePair = true;
        }
      } else {
        canMakePair = true;
      }
    }
  } else {
    canMakePair = true;
  }
  return canMakePair;
}

function limitNumberWithinRange(num, min, max) {
  const parsed = parseInt(num);
  const MIN = min ?? parsed;
  const MAX = max ?? parsed;
  return Math.min(Math.max(parsed, MIN), MAX);
}

execute(
  JSON.parse(workerData.avoidMatch),
  teams,
  gamesData,
  objcount,
  final,
  minimumGamesPerTeam,
  opponents,
  weightage,
  gamesRestrictions,
  dateTimeRestrictionsData,
  venueRestrictions
).then((result) => parentPort.postMessage(result));

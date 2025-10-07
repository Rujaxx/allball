const { workerData, parentPort } = require("worker_threads");

const teams = JSON.parse(workerData.teams);
const gamesdata = JSON.parse(workerData.games);

let objcount = {};
let final = [];
let minimumGamesPerTeam = workerData.minNumberOfGamesPerTeam;

async function pairup(
  avoidMatch,
  teams,
  gamesdata,
  objcount,
  final,
  minimumGamesPerTeam
) {
  return new Promise((resolve) => {
    let divisionBasedTeams = teams;
    const matchupData = avoidMatch;
    if (divisionBasedTeams.length > 0) {
      for (let eachDivision of divisionBasedTeams) {
        if (eachDivision.teams.length > 2) {
          let teams = eachDivision;
          let matchup = [];
          let games = [];
          if (matchupData.length > 0) {
            matchup = Object.values(matchupData).filter((el) => {
              if (el.division == teams.teams[0].division) {
                return el;
              }
            });
          }
          if (gamesdata.length > 0) {
            games = Object.values(gamesdata).filter((el) => {
              if (el.divisionid == teams.teams[0].division) {
                return el;
              }
            });
          }

          if (
            minimumGamesPerTeam &&
            minimumGamesPerTeam >= teams.teams.length
          ) {
            for (
              var t = 0;
              t < Math.ceil(minimumGamesPerTeam / (teams.teams.length - 1));
              t++
            ) {
              getRoundRobinPairs(teams.teams, objcount, final, matchup);
            }
          } else {
            getRoundRobinPairs(teams.teams, objcount, final, matchup);
          }
          if (
            matchup.length > 0 &&
            teams.teams.length != matchup[0].teams.length
          ) {
            generateEqualPairs(
              final,
              matchup,
              teams.teams,
              minimumGamesPerTeam,
              objcount
            );
          }
        }
      }
    }

    // filter now pairs on the basis of division id and shceduled games
    if (gamesdata.length > 0 && final.length > 0) {
      for (var i = 0; i < gamesdata.length; i++) {
        let counter = getScheduleCount(
          gamesdata[i].teams[0].teamid.toString(),
          gamesdata[i].teams[1].teamid.toString(),
          gamesdata
        );
        let ct = counter;
        for (let fin = 0; fin < final.length; fin++) {
          if (
            (gamesdata[i].teams[0].teamid.toString() ==
              final[fin].teams[0]._id.toString() &&
              gamesdata[i].teams[1].teamid.toString() ==
                final[fin].teams[1]._id.toString()) ||
            (gamesdata[i].teams[1].teamid.toString() ==
              final[fin].teams[0]._id.toString() &&
              gamesdata[i].teams[0].teamid.toString() ==
                final[fin].teams[1]._id.toString())
          ) {
            if (ct > 0) {
              final.splice(fin, 1);
            }
            ct--;
          }
        }
      }
    }
    resolve(final);
  });
}

function getScheduleCount(team1, team2, gamesdata) {
  let counter = 0;
  for (let x = 0; x < gamesdata.length; x++) {
    if (
      (gamesdata[x].teams[0].teamid.toString() == team1 &&
        team2 == gamesdata[x].teams[1].teamid.toString()) ||
      (gamesdata[x].teams[0].teamid.toString() == team2 &&
        team1 == gamesdata[x].teams[1].teamid.toString())
    ) {
      counter++;
    }
  }
  return counter;
}

function getRoundRobinPairs(teams, objcount, final, matchup) {
  if (teams.length != matchup.length) {
    for (let x = 0; x < teams.length - 1; x++) {
      for (let y = x; y < teams.length - 1; y++) {
        let avoidMatchCheck = false;
        for (let t of matchup) {
          if (
            t.teams.includes(teams[x]._id.toString()) &&
            t.teams.includes(teams[y + 1]._id.toString())
          ) {
            avoidMatchCheck = true;
          }
        }
        if (avoidMatchCheck) {
          // should not pairup match with matchup restrictions
          break;
        }
        if (teams[x]._id.toString() != teams[y + 1]._id.toString()) {
          // should not pair same team vs same team
          let obj = {
            type: "MATCH",
            name: teams[x].abbr + " vs " + teams[y + 1].abbr,
            division: teams[x].divisionDetail,
            teams: [teams[x], teams[y + 1]],
          };
          objcount[teams[x]._id.toString()] =
            (objcount[teams[x]._id.toString()] || 0) + 1;
          objcount[teams[y + 1]._id.toString()] =
            (objcount[teams[y + 1]._id.toString()] || 0) + 1;
          final.push(obj);
        }
      }
    }
  }
}

function generateEqualPairs(
  final,
  matchup,
  teams,
  minimumGamesPerTeam,
  objcount
) {
  let newArray = teams;
  let newMatchupArray = matchup;
  let uncomonElements = newArray.filter(function (val) {
    return newMatchupArray.indexOf(val) == -1;
  });
  if (teams.length != matchup[0].teams.length) {
    for (let team of teams) {
      let loopShouldRun = Math.ceil(minimumGamesPerTeam - objcount[team])
        ? 0
        : minimumGamesPerTeam;
      if (!objcount[team]) {
        createExtraPairs(loopShouldRun, uncomonElements, team, final, objcount);
      } else if (objcount[team]) {
        if (objcount[team] < minimumGamesPerTeam) {
          loopShouldRun = Math.ceil(
            minimumGamesPerTeam - objcount[team]._id.toString()
          );
          createExtraPairs(
            loopShouldRun,
            uncomonElements,
            team,
            final,
            objcount
          );
        }
      }
    }
  }
}

function createExtraPairs(
  loopShouldRun,
  uncomonElements,
  team,
  final,
  objcount
) {
  let ct = 0;
  for (let x = 0; x < loopShouldRun; x++) {
    let obj = {};
    if (!uncomonElements[x]) {
      if (!uncomonElements[ct]) {
        ct = 1;
      }
      if (uncomonElements.length == 1) {
        ct = 0;
      }
      (obj["type"] = "Match"),
        (obj["name"] = team.abbr + " vs " + uncomonElements[ct].abbr),
        (obj["division"] = team.divisionDetail),
        (obj["teams"] = [team, uncomonElements[ct]]),
        (objcount[team._id.toString()] =
          (objcount[team._id.toString()] || 0) + 1);
      objcount[uncomonElements[ct]._id.toString()] =
        (objcount[uncomonElements[ct]._id.toString()] || 0) + 1;

      ct++;
    } else {
      (obj["type"] = "Match"),
        (obj["name"] = team.abbr + " vs " + uncomonElements[x].abbr),
        (obj["division"] = team.divisionDetail),
        (obj["teams"] = [team, uncomonElements[x]]),
        (objcount[team._id.toString()] =
          (objcount[team._id.toString()] || 0) + 1);
      objcount[uncomonElements[x]._id.toString()] =
        (objcount[uncomonElements[x]._id.toString()] || 0) + 1;
    }
    final.push(obj);
  }
}

pairup(
  JSON.parse(workerData.avoidMatch),
  teams,
  gamesdata,
  objcount,
  final,
  minimumGamesPerTeam
).then((result) => parentPort.postMessage(result));
// console.log('objcount ',objcount);

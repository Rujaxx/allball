const { workerData, parentPort } = require("worker_threads");
const logger = require("../../../app-config/utills/winston.util");

const scheduledData= JSON.parse(workerData.scheduledData);
const generalRestriction= JSON.parse(workerData.generalRestriction);
const getParticipantsDetails = JSON.parse(workerData.getParticipantsDetails);
const eventRequirements = JSON.parse(workerData.eventRequirements);
const playerEventWaiver = JSON.parse(workerData.playerEventWaiver);
const coachEventWaiver = JSON.parse(workerData.coachEventWaiver);
const exportType = JSON.parse(workerData.exportType);
const checkEvent = JSON.parse(workerData.checkEvent);

async function execute(
    scheduledData,
    generalRestriction,
    getParticipantsDetails,
    eventRequirements,
    playerEventWaiver,
    coachEventWaiver,
    exportType,
    checkEvent
) {
  return new Promise((resolve, reject) => {
    try{
        let scheduledTeamCount = {};
        let teamsDataCollection = {};
        let totalGames = {};
        let publishedGames = {};
        let unPublishedScheduledGames = {};
        let repeatMatchupTeams = {};
        let homeTeamCount = {};
        let teamIds = {};
        scheduledData.forEach((element) => {
        if (!element.leftTeamId || !element.rightTeamId) {
          return [];
        }
        if (element.hasOwnProperty("date") == false) {
            element.pairname =
            element.teams[0].realName + " vs " + element.teams[1].realName;
            element.date = "";
            element.timeslot = "";
            element.gameDuration = checkEvent.gameDuration;
            element.status = "Unscheduled";
            element.matchType = "League";
            element.gender = element.division.gender;
            element.poolName = "";
            element.venueName = "";
            element.courtName = "";
            ``;
            element.courtRating = "";
            element.teamAdistanceWithVenue = "";
            element.teamBdistanceWithVenue = "";
            // element.distanceBetweeenTeams = element.distanceBetweeenTeams;
            element.leftTeamName = element.teams[0].realName;
            element.rightTeamName = element.teams[1].realName;
            element.leftTeamCoach = element.teams[0].coachName
            ? element.teams[0].coachName
            : "";
            element.rightTeamCoach = element.teams[1].coachName
            ? element.teams[1].coachName
            : "";
            element.coachPair =
            element.leftTeamCoach + " - " + element.rightTeamCoach;
            element.homeTeam = "";
            element.refree = "";
            element.refreeFilled = "";
            element.rsvpRefreeNames = "";
            element.cloackManager = "";
            element.cloackFilled = "";
            element.rsvpClockMangerNames = "";
            element.scoreKeeper = "";
            element.scoreKeeperFilled = "";
            element.rsvpScoreKeepersNames = "";
            element.sameCity = generalRestriction.sameCity == true ? "Kept" : "";
            element.sameOrg = generalRestriction.sameOrg == true ? "Kept" : "";
            element.leftTeamId = element.teams[0]._id;
            element.rightTeamId = element.teams[1]._id;
            element._id = "";
            element.publishedOn = "";
            element.leftTeamGameTier = element.teams[0].minimumGamePerteam;
            element.rightTeamGameTier = element.teams[1].minimumGamePerteam;
            element.divisionName = element.division.divisionName;
            element.leftdivisionName = element.teams[0].divisionDetail.divisionName;
            element.rightdivisionName =
            element.teams[1].divisionDetail.divisionName;
            element.divisionid = element.division._id;
            element.leftEventTeamName = element.teams[0].registeredName;
            element.rightEventTeamName = element.teams[1].registeredName;
            element.difference = "";
            element.mobileOverRide = "";
            element.rightTeamPaidStatus =
            element.teams[1].paid == true ? "Paid" : "Not Paid";
            element.leftTeamPaidStatus =
            element.teams[0].paid == true ? "Paid" : "Not Paid";
            element.leftTeamMaxGames = element.teams[0].yMax
            ? element.teams[0].yMax
            : "-";
            element.rightTeamMaxGames = element.teams[1].yMax
            ? element.teams[1].yMax
            : "-";
            delete element.type;
            delete element.name;
            delete element.division;
            delete element.teams;
            delete element.distace;
        }

        teamIds[element.leftTeamId.toString()] =
            teamIds[element.leftTeamId.toString()] || 0;
        teamIds[element.rightTeamId.toString()] =
            teamIds[element.rightTeamId.toString()] || 0;
        // get iterate count for each pair up either shceduled or unschdeuled
        scheduledTeamCount[
            element.leftTeamId.toString() + "-" + element.rightTeamId.toString()
        ] =
            scheduledTeamCount[
            element.leftTeamId.toString() + "-" + element.rightTeamId.toString()
            ] || 0;

        if (
            scheduledTeamCount.hasOwnProperty(
            element.leftTeamId.toString() + "-" + element.rightTeamId.toString()
            ) ||
            scheduledTeamCount.hasOwnProperty(
            element.rightTeamId.toString() + "-" + element.leftTeamId.toString()
            )
        ) {
            scheduledTeamCount[
            element.leftTeamId.toString() + "-" + element.rightTeamId.toString()
            ] += 1;
        }
        element.MatchIterate =
            scheduledTeamCount[
            element.leftTeamId.toString() + "-" + element.rightTeamId.toString()
            ];

        let leftTeamId = element.leftTeamId;
        let rightTeamId = element.rightTeamId;
        repeatMatchupTeams[leftTeamId] = repeatMatchupTeams[leftTeamId] || {};
        repeatMatchupTeams[rightTeamId] = repeatMatchupTeams[rightTeamId] || {};

        unPublishedScheduledGames[element.leftTeamId] =
            unPublishedScheduledGames[element.leftTeamId] || 0;
        unPublishedScheduledGames[element.rightTeamId] =
            unPublishedScheduledGames[element.rightTeamId] || 0;

        // logic here for teams data
        if (exportType.length >= 2 || exportType[0] == "teamsData") {
            // get count of total , schdeuled, published games along with repeat matchup
            if (teamsDataCollection.hasOwnProperty(element.leftTeamId.toString())) {
            if (totalGames.hasOwnProperty(element.leftTeamId.toString())) {
                totalGames[element.leftTeamId] += 1;
                teamsDataCollection[element.leftTeamId].totalGames =
                totalGames[element.leftTeamId];
            }
            if (publishedGames.hasOwnProperty(element.leftTeamId.toString())) {
                if (element.status == "Published") {
                publishedGames[element.leftTeamId] += 1;
                teamsDataCollection[element.leftTeamId].publishedGames =
                    publishedGames[element.leftTeamId];
                }
            }
            if (
                unPublishedScheduledGames.hasOwnProperty(
                element.leftTeamId.toString()
                )
            ) {
                if (element.status == "Unpublished") {
                unPublishedScheduledGames[element.leftTeamId] += 1;
                teamsDataCollection[
                    element.leftTeamId
                ].unPublishedScheduledGames =
                    unPublishedScheduledGames[element.leftTeamId];
                }
            }

            // repeat Matchup
            if (repeatMatchupTeams[leftTeamId].hasOwnProperty(rightTeamId)) {
                repeatMatchupTeams[leftTeamId][rightTeamId] += 1;
                let arr = Object.values(repeatMatchupTeams[leftTeamId]);
                teamsDataCollection[leftTeamId].repeatMatchup = Math.max(...arr);
            } else {
                repeatMatchupTeams[leftTeamId][rightTeamId] = 1;
                teamsDataCollection[leftTeamId].repeatMatchup = 1;
            }
            teamsDataCollection[element.leftTeamId]["paymentStatus"] =
                element.leftTeamPaidStatus;
            teamsDataCollection[element.leftTeamId].unscheduledCount =
                element.teamCount ? element.teamCount[leftTeamId] : 0;
            } else {
            teamsDataCollection[element.leftTeamId] = {
                teamId: element.leftTeamId,
                teamName: element.leftTeamName,
                teamCoach: element.leftTeamCoach,
                paymentStatus: element.leftTeamPaidStatus,
                minGames: element.leftTeamGameTier,
                maxGames: element.leftTeamMaxGames,
                unscheduledCount: element.teamCount
                ? element.teamCount[leftTeamId]
                : 0,
                totalGames: 1,
                divisionName: element.leftdivisionName, //:element.divisionName,
                divisionid: element.divisionid.toString(),
                eventTeamName: element.leftEventTeamName,
            };
            totalGames[element.leftTeamId] = 1;
            teamsDataCollection[element.leftTeamId].publishedGames =
                element.status == "Published" ? 1 : 0;
            teamsDataCollection[element.leftTeamId].unPublishedScheduledGames =
                element.status == "Unpublished" ? 1 : 0;
            unPublishedScheduledGames[element.leftTeamId] =
                element.status == "Unpublished" ? 1 : 0;
            publishedGames[element.leftTeamId] =
                element.status == "Published" ? 1 : 0;
            if (
                repeatMatchupTeams[leftTeamId].hasOwnProperty(rightTeamId) == false
            ) {
                repeatMatchupTeams[leftTeamId][rightTeamId] = 1;
                teamsDataCollection[leftTeamId].repeatMatchup = 1;
            }
            }

            if (
            teamsDataCollection.hasOwnProperty(element.rightTeamId.toString())
            ) {
            if (totalGames.hasOwnProperty(element.rightTeamId.toString())) {
                totalGames[element.rightTeamId] += 1;
                teamsDataCollection[element.rightTeamId].totalGames =
                totalGames[element.rightTeamId];
            }
            if (publishedGames.hasOwnProperty(element.rightTeamId.toString())) {
                if (element.status == "Published") {
                publishedGames[element.rightTeamId] += 1;
                teamsDataCollection[element.rightTeamId].publishedGames =
                    publishedGames[element.rightTeamId];
                }
            }
            if (
                unPublishedScheduledGames.hasOwnProperty(
                element.rightTeamId.toString()
                )
            ) {
                if (element.status == "Unpublished") {
                unPublishedScheduledGames[element.rightTeamId] += 1;
                teamsDataCollection[
                    element.rightTeamId
                ].unPublishedScheduledGames =
                    unPublishedScheduledGames[element.rightTeamId];
                }
            }

            // // repeat Matchup
            if (repeatMatchupTeams[rightTeamId].hasOwnProperty(leftTeamId)) {
                repeatMatchupTeams[rightTeamId][leftTeamId] += 1;
                let arr = Object.values(repeatMatchupTeams[rightTeamId]);
                teamsDataCollection[rightTeamId].repeatMatchup = Math.max(...arr);
            } else {
                repeatMatchupTeams[rightTeamId][leftTeamId] = 1;
                teamsDataCollection[rightTeamId].repeatMatchup = 1;
            }
            teamsDataCollection[element.rightTeamId]["paymentStatus"] =
                element.rightTeamPaidStatus;
            teamsDataCollection[element.rightTeamId].unscheduledCount =
                element.teamCount ? element.teamCount[rightTeamId] : 0;
            } else {
            teamsDataCollection[element.rightTeamId] = {
                teamId: element.rightTeamId,
                teamName: element.rightTeamName,
                teamCoach: element.rightTeamCoach,
                paymentStatus: element.rightTeamPaidStatus,
                minGames: element.rightTeamGameTier,
                maxGames: element.rightTeamMaxGames,
                unscheduledCount: element.teamCount
                ? element.teamCount[rightTeamId]
                : 0,
                totalGames: 1,
                divisionName: element.rightdivisionName, //element.divisionName,
                divisionid: element.divisionid.toString(),
                eventTeamName: element.rightEventTeamName,
            };
            totalGames[element.rightTeamId] = 1;
            teamsDataCollection[element.rightTeamId].publishedGames =
                element.status == "Published" ? 1 : 0;
            teamsDataCollection[element.rightTeamId].unPublishedScheduledGames =
                element.status == "Unpublished" ? 1 : 0;
            unPublishedScheduledGames[element.rightTeamId] =
                element.status == "Unpublished" ? 1 : 0;
            publishedGames[element.rightTeamId] =
                element.status == "Published" ? 1 : 0;
            if (
                repeatMatchupTeams[rightTeamId].hasOwnProperty(leftTeamId) == false
            ) {
                repeatMatchupTeams[rightTeamId][leftTeamId] = 1;
                teamsDataCollection[rightTeamId].repeatMatchup = 1;
            }
            }

            // Home Game Percentage calculations
            homeTeamCount[leftTeamId] = homeTeamCount[leftTeamId] || 0;
            homeTeamCount[rightTeamId] = homeTeamCount[rightTeamId] || 0;
            if (element.homeTeam) {
            if (element.homeTeam == element.leftTeamName) {
                homeTeamCount[leftTeamId] += 1;
            }
            if (element.homeTeam == element.rightTeamName) {
                homeTeamCount[rightTeamId] += 1;
            }
            }
            teamsDataCollection[element.rightTeamId].teamHomeCount =
            homeTeamCount[rightTeamId];
            teamsDataCollection[element.leftTeamId].teamHomeCount =
            homeTeamCount[leftTeamId];
        }
        });
        resolve({
        scheduledData: scheduledData,
        teamsDataCollection: Object.values(teamsDataCollection),
        repeatMatchupTeams: repeatMatchupTeams,
        teamIds: teamIds,
        participantsDetail: getParticipantsDetails,
        eventRequirements: removeDuplicates(eventRequirements),
        eaventWaiver: [playerEventWaiver, coachEventWaiver],
        });
    } catch (error) {
        logger.error("exportExcelData: internal error", { error });
        reject(error);
    }
  });
}

function removeDuplicates(arr) {
  let unique = [];
  arr.forEach((element) => {
    if (!unique.includes(element)) {
      unique.push(element);
    }
  });
  return unique;
}

execute(
  scheduledData,
  generalRestriction,
  getParticipantsDetails,
  eventRequirements,
  playerEventWaiver,
  coachEventWaiver,
  exportType,
  checkEvent
)
  .then((result) => {
    parentPort.postMessage({ result })
  })
  .finally((error) => {
    parentPort.postMessage({ error });
  });

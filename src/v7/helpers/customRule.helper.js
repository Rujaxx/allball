const moment = require("moment");
const RestrictionStatusModel = require("../modules/schedulegames/restrictionmodule/restrictionStatus.model");
const ScheduleGamesModel =
  require("../modules/schedulegames/schedulegames.model").default;
const EventRegistrationModel =
  require("../modules/eventRegistration/eventRegistration.model").default;

exports.customRuleStatus = async ({ restriction }) => {
  try {
    // check restriction dynamic red or green
    let findScheduledGames = await ScheduleGamesModel.find({
      eventid: restriction.event,
      $or: [{ "teams.teamid": { $in: restriction.teams } }],
      isPracticeGame: false,
    }).lean();
    let restrictionStatus = {};
    let arr = [];
    if (findScheduledGames.length > 0) {
      let teamDetails = [];
      if (restriction.teams.length > 0) {
        teamDetails = await EventRegistrationModel.find({
          team: { $in: restriction.teams },
          event: restriction.event,
        });
      }
      restriction = JSON.parse(JSON.stringify(restriction));
      for (let game of findScheduledGames) {
        game = JSON.parse(JSON.stringify(game));
        const teamsArray = [
          game.teams[0]?.teamid,
          game.teams[1]?.teamid,
        ].filter(Boolean);
        let commons = [];
        let commonids = [];
        commons = teamDetails.filter((x) => {
          if (teamsArray.includes(x.team.toString())) {
            commonids.push(x.team.toString());
            return true;
          }
        });
        // venue court restriction v2
        if (restriction.restriction === "venueV2") {
          if (restriction.courtIds.length > 0) {
            let string = ``;
            let teamid = [];
            if (commons.length > 1) {
              teamid = teamsArray;
              string = `${commons[0].registeredName} and ${commons[1].registeredName} : Venue and Courts custom rule.`;
            }
            if (commons.length == 1) {
              teamid = [commons[0].team];
              string = `${commons[0].registeredName} : Venue and Courts custom rule.`;
            }
            let status = "pass";
            if (restriction.courtIds.length > 0) {
              if (!restriction.courtIds.includes(game.courtid.toString())) {
                status = "failed";
              }
            }
            restrictionStatus = {
              eventid: game.eventid,
              scheduleid: game._id,
              description: string,
              restrictionid: restriction._id,
              status: status,
              teamid,
            };
            arr.push(restrictionStatus);
          }
        }
        if (restriction.restriction === "availabilityV2") {
          let string = "";
          if (commons.length > 1) {
            string = `${commons[0].registeredName} and ${commons[1].registeredName} : Availability custom rule.`;
          }
          if (commons.length == 1) {
            string = `${commons[0].registeredName} : Availability custom rule.`;
          }
          let dayFlag = true;
          let modifiedDate = new Date(game.date).toISOString().split("T")[0];
          let slotTime = moment(game.startTime.toString(), "hh:mm a");
          let slotEndTime = moment(game.endTime.toString(), "hh:mm a");
          restrictionStatus = {
            eventid: restriction.event,
            scheduleid: game._id,
            teamid: commonids,
            description: string,
            restrictionid: restriction._id,
          };
          if (restriction.specificDay.length > 0) {
            for (let singleDate of restriction.specificDay) {
              let checkStartTime = moment(singleDate.startTime, "hh:mm a");
              let checkEndTime = moment(singleDate.endTime, "hh:mm a");
              singleDate.date = new Date(singleDate.date)
                .toISOString()
                .split("T")[0];
              if (
                moment(singleDate.date).format("YYYY-MM-DD") ==
                moment(modifiedDate).format("YYYY-MM-DD")
              ) {
                dayFlag = false;
                if (singleDate.available) {
                  // even though its true but its not available on that date
                  restrictionStatus.status = "failed";
                  arr.push(restrictionStatus);
                  break;
                }
                if (
                  slotTime.isSameOrAfter(checkStartTime) &&
                  slotTime.isSameOrBefore(checkEndTime) &&
                  slotEndTime.isSameOrAfter(checkStartTime) &&
                  slotEndTime.isSameOrBefore(checkEndTime)
                ) {
                  restrictionStatus.status = "pass";
                  arr.push(restrictionStatus);
                  break;
                } else {
                  restrictionStatus.status = "failed";
                  arr.push(restrictionStatus);
                  break;
                }
              }
            }
          }

          if (restriction.standardAvailability.length > 0) {
            let dayMatched = false;
            let arrayOfDays = restriction.standardAvailability.map(
              (x) => x.day
            );
            if (
              arrayOfDays.includes(
                moment(modifiedDate).format("ddd").toLowerCase()
              )
            ) {
              dayMatched = true;
            }
            if (!dayMatched && dayFlag) {
              restrictionStatus.status = "failed";
              arr.push(restrictionStatus);
            }
            for (let singleDate of restriction.standardAvailability) {
              let checkStartTime = moment(singleDate.startTime, "hh:mm a");
              let checkEndTime = moment(singleDate.endTime, "hh:mm a");

              if (
                singleDate.day ===
                  moment(modifiedDate).format("ddd").toLowerCase() &&
                dayFlag
              ) {
                if (
                  slotTime.isSameOrAfter(checkStartTime) &&
                  slotTime.isSameOrBefore(checkEndTime) &&
                  slotEndTime.isSameOrAfter(checkStartTime) &&
                  slotEndTime.isSameOrBefore(checkEndTime)
                ) {
                  restrictionStatus.status = "pass";
                  arr.push(restrictionStatus);
                  break;
                } else {
                  restrictionStatus.status = "failed";
                  arr.push(restrictionStatus);
                  break;
                }
              }
            }
          } else {
            restrictionStatus.status = "failed";
            arr.push(restrictionStatus);
          }
        }
        if (
          restriction.restriction === "matchupsV2" &&
          teamsArray.length === 2
        ) {
          let string = "";
          let teamid = [];
          if (commons.length > 1) {
            teamid = teamsArray;
            string = `${commons[0].registeredName} and ${commons[1].registeredName} : Matchup custom rule.`;
          }
          if (commons.length == 1) {
            teamid.push(commons[0]);
            string = `${commons[0].registeredName} : Matchup custom rule.`;
          }

          let status =
            (restriction?.matchupAboveTeamIds.includes(teamsArray[0]) &&
              restriction?.matchupBelowTeamIds.includes(teamsArray[1])) ||
            (restriction?.matchupAboveTeamIds.includes(teamsArray[1]) &&
              restriction?.matchupBelowTeamIds.includes(teamsArray[0]));
          restrictionStatus = {
            eventid: game.eventid,
            scheduleid: game._id,
            description: string,
            restrictionid: restriction._id,
            status: status ? "failed" : "pass",
            teamid,
          };
          arr.push(restrictionStatus);
        }
      }
      await RestrictionStatusModel.create(arr);
    }
  } catch (error) {
    throw new Error(error.message);
  }
};

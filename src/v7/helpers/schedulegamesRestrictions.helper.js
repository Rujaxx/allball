const mongoose = require("mongoose");
const moment = require("moment");
const ScheduleGamesModel =
  require("../modules/schedulegames/schedulegames.model").default;
const SpecificRestrictionModel = require("../modules/eventSchedule/specificRestrictions.model");
const GeneralRestrictionModel = require("../modules/eventSchedule/generalRestriction.model");
const RestrictionStatusModel = require("../modules/schedulegames/restrictionmodule/restrictionStatus.model");
const VenueModel = require("../modules/venue/venue.model").default;
const ManualSchedulerSettingsModel = require("../modules/eventSchedule/manualSchedulerSettings.model");
const logger = require("../utils/winston.util").default;
const {
  perWeekAssistantHepler,
  getPerWeekGames,
} = require("./autofillPerWeekPerTeam.helper");
const {
  getNearestVenueByMinutesInTravel,
} = require("./travelDistanceCalulation.helper");
const { incrementTimeSane, reduceTime } = require("./incrementTime");
const { capitalizeFirstLetter } = require("../../common/helpers/string-utils");
const schedulegameRestrictionsHelper = async ({
  eventid,
  gameDuration,
  result,
  team1,
  team2,
  condition = {},
  affectedGameIds = [],
  teamsArray,
  team1Reg,
  team2Reg,
  manualAssistantOn = false,
  checkDefaultOnly = false,
  getGeneralRestricition,
  manualSettings,
  totalScheduleGames,
  restrictionsArray,
}) => {
  try {
    if (!team1Reg || !team2Reg) {
      return affectedGameIds;
    }
    const promises = [];

    if (!getGeneralRestricition) {
      promises.push(
        GeneralRestrictionModel.findOne({ event: eventid })
          .select(
            "_id sameCityOn sameOrganizationOn travel gamesPerWeek gamesPerDay allowBackToBackOn"
          )
          .lean()
          .then((result) => (getGeneralRestricition = result))
      );
    }

    if (!manualSettings) {
      promises.push(
        ManualSchedulerSettingsModel.findOne({ event: eventid })
          .select(
            "_id travelOn datesAvailabilityOn venueOn gamesPerWeekOn gamesPerDayOn allowBackToBackOn"
          )
          .lean()
          .then((result) => (manualSettings = result))
      );
    }

    if (!restrictionsArray) {
      promises.push(
        RestrictionStatusModel.find({ scheduleid: result._id })
          .select(
            "_id eventid scheduleid restrictionid description overrideStatus"
          )
          .lean()
          .then((result) => (restrictionsArray = result))
      );
    }
    if (!totalScheduleGames) {
      promises.push(
        ScheduleGamesModel.find({
          eventid: eventid,
          ...condition,
        })
          .select("_id teams.teamid date status isMoved startTime endTime")
          .sort({ eventid: -1 })
          .lean()
          .then((result) => (totalScheduleGames = result))
      );
    }

    await Promise.all(promises);

    let restrictionStatus = {};
    let arr = [];
    if (!getGeneralRestricition.sameCityOn) {
      let getOverridekey = restrictionsArray.find((singleItem) => {
        if (
          singleItem.eventid.toString() == eventid.toString() &&
          singleItem.scheduleid.toString() == result._id.toString() &&
          singleItem.restrictionid.toString() ==
            getGeneralRestricition._id.toString() &&
          singleItem.description == "Same city restriction." &&
          singleItem.overrideStatus
        ) {
          return singleItem;
        }
      });
      restrictionStatus = {
        status:
          team1.address.city.toLowerCase() != team2.address.city.toLowerCase()
            ? "pass"
            : "failed",
      };
      if (getOverridekey) {
        restrictionStatus.status = "pass";
        restrictionStatus.overrideStatus = true;
      }
      arr.push({
        updateOne: {
          filter: {
            eventid: eventid,
            scheduleid: result._id,
            restrictionid: getGeneralRestricition._id,
            description: "Same city restriction.",
          },
          update: {
            $set: {
              teamid: [team1._id, team2._id],
              ...restrictionStatus,
            },
          },
          upsert: true,
        },
      });
    }
    if (!getGeneralRestricition.sameOrganizationOn) {
      let getOverridekey = restrictionsArray.find((singleItem) => {
        if (
          singleItem.eventid.toString() == eventid.toString() &&
          singleItem.scheduleid.toString() == result._id.toString() &&
          singleItem.restrictionid.toString() ==
            getGeneralRestricition._id.toString() &&
          singleItem.description == "Same organization restriction." &&
          singleItem.overrideStatus
        ) {
          return singleItem;
        }
      });
      restrictionStatus = {
        status: checkClubSchoolName(team1, team2) ? "pass" : "failed",
      };
      if (getOverridekey) {
        restrictionStatus.status = "pass";
        restrictionStatus.overrideStatus = true;
      }
      arr.push({
        updateOne: {
          filter: {
            eventid: eventid,
            scheduleid: result._id,
            restrictionid: getGeneralRestricition._id,
            description: "Same organization restriction.",
          },
          update: {
            $set: {
              teamid: [team1._id, team2._id],
              ...restrictionStatus,
            },
          },
          upsert: true,
        },
      });
    }

    if (getGeneralRestricition.travel > 0) {
      const allotedVenue =
        result.allotedVenue ??
        (await VenueModel.findById(result.venueid)
          .select("venueLocation venueName")
          .lean());
      // for team 1
      let travelPassed1 = await getNearestVenueByMinutesInTravel({
        teamCoordinates: team1.location.coordinates,
        venueLocation: [allotedVenue.venueLocation],
        minutes: getGeneralRestricition.travel,
      });
      let string1 = `${capitalizeFirstLetter(
        team1Reg.registeredName
      )} travel restriction.`;
      let getOverridekey = restrictionsArray.find((singleItem) => {
        if (
          singleItem.eventid.toString() == eventid.toString() &&
          singleItem.scheduleid.toString() == result._id.toString() &&
          singleItem.restrictionid.toString() ==
            getGeneralRestricition._id.toString() &&
          singleItem.description == string1 &&
          singleItem.overrideStatus
        ) {
          return singleItem;
        }
      });

      restrictionStatus = {
        status: travelPassed1.length > 0 ? "pass" : "failed",
      };
      if (!manualSettings.travelOn && manualAssistantOn) {
        restrictionStatus.status = "pass";
        restrictionStatus.overrideStatus = true;
      }
      if (getOverridekey) {
        restrictionStatus.status = "pass";
        restrictionStatus.overrideStatus = true;
      }
      arr.push({
        updateOne: {
          filter: {
            eventid: result.eventid,
            scheduleid: result._id,
            description: string1,
            restrictionid: getGeneralRestricition._id,
          },
          update: {
            $set: {
              teamid: [team1._id],
              ...restrictionStatus,
            },
          },
          upsert: true,
        },
      });
      let travelPassed2 = await getNearestVenueByMinutesInTravel({
        teamCoordinates: team2.location.coordinates,
        venueLocation: [allotedVenue.venueLocation],
        minutes: getGeneralRestricition.travel,
      });
      let string2 = `${capitalizeFirstLetter(
        team2Reg.registeredName
      )} travel restriction.`;
      let getOverridekey2 = restrictionsArray.find((singleItem) => {
        if (
          singleItem.eventid.toString() == eventid.toString() &&
          singleItem.scheduleid.toString() == result._id.toString() &&
          singleItem.restrictionid.toString() ==
            getGeneralRestricition._id.toString() &&
          singleItem.description == string2 &&
          singleItem.overrideStatus
        ) {
          return singleItem;
        }
      });
      restrictionStatus = {
        status: travelPassed2.length > 0 ? "pass" : "failed",
      };
      if (!manualSettings.travelOn && manualAssistantOn) {
        restrictionStatus.status = "pass";
        restrictionStatus.overrideStatus = true;
      }
      if (getOverridekey2) {
        restrictionStatus.status = "pass";
        restrictionStatus.overrideStatus = true;
      }
      arr.push({
        updateOne: {
          filter: {
            eventid: result.eventid,
            scheduleid: result._id,
            description: string2,
            restrictionid: getGeneralRestricition._id,
          },
          update: {
            $set: {
              teamid: [team2._id],
              ...restrictionStatus,
            },
          },
          upsert: true,
        },
      });
    }
    if (!checkDefaultOnly) {
      // get specific restrictions
      let getRestrictions = await SpecificRestrictionModel.aggregate([
        {
          $match: {
            isDeleted: false,
            event: mongoose.Types.ObjectId(eventid),
            $or: [
              { teams: { $in: [mongoose.Types.ObjectId(teamsArray[0])] } },
              { teams: { $in: [mongoose.Types.ObjectId(teamsArray[1])] } },
            ],
          },
        },
        {
          $lookup: {
            from: "teams",
            localField: "teams",
            foreignField: "_id",
            as: "teamDetails",
            pipeline: [
              {
                $project: {
                  name: 1,
                },
              },
            ],
          },
        },
      ]);
      if (getRestrictions.length > 0) {
        getRestrictions = JSON.parse(JSON.stringify(getRestrictions));
        for (let item of getRestrictions) {
          // matchup restriction
          if (item.restriction === "matchupsV2") {
            let getOverridekey = restrictionsArray.find((singleItem) => {
              if (
                singleItem.restrictionid.toString() == item._id.toString() &&
                singleItem.overrideStatus
              ) {
                return singleItem;
              }
            });
            let commons = [];
            commons = item.teams.filter((x) => teamsArray.includes(x));
            let string = "";
            let teamid = [];
            if (commons.length > 1) {
              teamid.push(team1._id, team2._id);
              string = `${team1Reg.registeredName} and ${team2Reg.registeredName} : Matchup custom rule.`;
            }
            if (commons.length == 1) {
              if (commons.includes(teamsArray[0])) {
                teamid.push(teamsArray[0]);
                string = `${team1Reg.registeredName} : Matchup custom rule.`;
              }
              if (commons.includes(teamsArray[1])) {
                teamid.push(teamsArray[1]);
                string = `${team2Reg.registeredName} : Matchup custom rule.`;
              }
            }
            let status =
              (item.matchupAboveTeamIds.includes(teamsArray[0]) &&
                item.matchupBelowTeamIds.includes(teamsArray[1])) ||
              (item.matchupAboveTeamIds.includes(teamsArray[1]) &&
                item.matchupBelowTeamIds.includes(teamsArray[0]));
            restrictionStatus = {
              description: string,
              status: status ? "failed" : "pass",
            };
            if (getOverridekey) {
              restrictionStatus.status = "pass";
              restrictionStatus.overrideStatus = true;
            }
            arr.push({
              updateOne: {
                filter: {
                  eventid: eventid,
                  scheduleid: result._id,
                  restrictionid: item._id,
                },
                update: {
                  $set: {
                    ...restrictionStatus,
                    teamid,
                  },
                },
                upsert: true,
              },
            });
          }

          // date time v2
          if (item.restriction === "availabilityV2") {
            let getOverridekey = restrictionsArray.find((singleItem) => {
              if (
                singleItem.restrictionid.toString() == item._id.toString() &&
                singleItem.overrideStatus
              ) {
                return singleItem;
              }
            });
            let commons = [];
            commons = item.teams.filter((x) => teamsArray.includes(x));
            let string = "";
            if (commons.length > 1) {
              string = `${team1Reg.registeredName} and ${team2Reg.registeredName} : Availability custom rule.`;
            }
            if (commons.length == 1) {
              if (commons.includes(teamsArray[0])) {
                string = `${team1Reg.registeredName} : Availability custom rule.`;
              }
              if (commons.includes(teamsArray[1])) {
                string = `${team2Reg.registeredName} : Availability custom rule.`;
              }
            }
            let dayFlag = true;
            let modifiedDate = new Date(result.date)
              .toISOString()
              .split("T")[0];
            let slotTime = moment(result.startTime.toString(), "hh:mm a");
            let slotEndTime = moment(result.endTime.toString(), "hh:mm a");
            if (item.specificDay.length > 0) {
              for (let singleDate of item.specificDay) {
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
                    restrictionStatus = {
                      description: string,
                      status: "failed",
                    };
                    if (
                      !manualSettings.datesAvailabilityOn &&
                      manualAssistantOn
                    ) {
                      restrictionStatus.status = "pass";
                      restrictionStatus.overrideStatus = true;
                    }
                    if (getOverridekey) {
                      restrictionStatus.status = "pass";
                      restrictionStatus.overrideStatus = true;
                    }
                    arr.push({
                      updateOne: {
                        filter: {
                          eventid: item.event,
                          scheduleid: result._id,
                          teamid: commons,
                          restrictionid: item._id,
                        },
                        update: {
                          $set: {
                            ...restrictionStatus,
                          },
                        },
                        upsert: true,
                      },
                    });
                    break;
                  }
                  if (
                    slotTime.isSameOrAfter(checkStartTime) &&
                    slotTime.isSameOrBefore(checkEndTime) &&
                    slotEndTime.isSameOrAfter(checkStartTime) &&
                    slotEndTime.isSameOrBefore(checkEndTime)
                  ) {
                    restrictionStatus = {
                      description: string,
                      status: "pass",
                    };
                    if (
                      !manualSettings.datesAvailabilityOn &&
                      manualAssistantOn
                    ) {
                      restrictionStatus.status = "pass";
                      restrictionStatus.overrideStatus = true;
                    }
                    arr.push({
                      updateOne: {
                        filter: {
                          eventid: item.event,
                          scheduleid: result._id,
                          teamid: commons,
                          restrictionid: item._id,
                        },
                        update: {
                          $set: {
                            ...restrictionStatus,
                          },
                        },
                        upsert: true,
                      },
                    });
                    break;
                  } else {
                    restrictionStatus = {
                      description: string,
                      status: "failed",
                    };
                    if (
                      !manualSettings.datesAvailabilityOn &&
                      manualAssistantOn
                    ) {
                      restrictionStatus.status = "pass";
                      restrictionStatus.overrideStatus = true;
                    }
                    if (getOverridekey) {
                      restrictionStatus.status = "pass";
                      restrictionStatus.overrideStatus = true;
                    }
                    arr.push({
                      updateOne: {
                        filter: {
                          eventid: item.event,
                          scheduleid: result._id,
                          teamid: commons,
                          restrictionid: item._id,
                        },
                        update: {
                          $set: {
                            ...restrictionStatus,
                          },
                        },
                        upsert: true,
                      },
                    });
                    break;
                  }
                }
              }
            }
            if (item.standardAvailability.length > 0) {
              let dayMatched = false;
              let arrayOfDays = item.standardAvailability.map((x) => x.day);
              if (
                arrayOfDays.includes(
                  moment(modifiedDate).format("ddd").toLowerCase()
                )
              ) {
                dayMatched = true;
              }
              if (!dayMatched && dayFlag) {
                restrictionStatus = {
                  description: string,
                  status: "failed",
                };
                if (!manualSettings.datesAvailabilityOn && manualAssistantOn) {
                  restrictionStatus.status = "pass";
                  restrictionStatus.overrideStatus = true;
                }
                if (getOverridekey) {
                  restrictionStatus.status = "pass";
                  restrictionStatus.overrideStatus = true;
                }
                arr.push({
                  updateOne: {
                    filter: {
                      eventid: item.event,
                      scheduleid: result._id,
                      teamid: commons,
                      restrictionid: item._id,
                    },
                    update: {
                      $set: {
                        ...restrictionStatus,
                      },
                    },
                    upsert: true,
                  },
                });
              }
              for (let singleDate of item.standardAvailability) {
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
                    restrictionStatus = {
                      description: string,
                      status: "pass",
                    };
                    if (
                      !manualSettings.datesAvailabilityOn &&
                      manualAssistantOn
                    ) {
                      restrictionStatus.status = "pass";
                      restrictionStatus.overrideStatus = true;
                    }
                    if (getOverridekey) {
                      restrictionStatus.status = "pass";
                      restrictionStatus.overrideStatus = true;
                    }
                    arr.push({
                      updateOne: {
                        filter: {
                          eventid: item.event,
                          scheduleid: result._id,
                          teamid: commons,
                          restrictionid: item._id,
                        },
                        update: {
                          $set: {
                            ...restrictionStatus,
                          },
                        },
                        upsert: true,
                      },
                    });
                    break;
                  } else {
                    restrictionStatus = {
                      description: string,
                      status: "failed",
                    };
                    if (
                      !manualSettings.datesAvailabilityOn &&
                      manualAssistantOn
                    ) {
                      restrictionStatus.status = "pass";
                      restrictionStatus.overrideStatus = true;
                    }
                    if (getOverridekey) {
                      restrictionStatus.status = "pass";
                      restrictionStatus.overrideStatus = true;
                    }
                    arr.push({
                      updateOne: {
                        filter: {
                          eventid: item.event,
                          scheduleid: result._id,
                          teamid: commons,
                          restrictionid: item._id,
                        },
                        update: {
                          $set: {
                            ...restrictionStatus,
                          },
                        },
                        upsert: true,
                      },
                    });
                    break;
                  }
                }
              }
            } else {
              restrictionStatus = {
                status: "failed",
                description: string,
              };
              if (!manualSettings.datesAvailabilityOn && manualAssistantOn) {
                restrictionStatus.status = "pass";
                restrictionStatus.overrideStatus = true;
              }
              if (getOverridekey) {
                restrictionStatus.status = "pass";
                restrictionStatus.overrideStatus = true;
              }
              arr.push({
                updateOne: {
                  filter: {
                    eventid: item.event,
                    scheduleid: result._id,
                    teamid: commons,
                    restrictionid: item._id,
                  },
                  update: {
                    $set: {
                      ...restrictionStatus,
                    },
                  },
                  upsert: true,
                },
              });
            }
          }

          // venuev2
          if (item.restriction === "venueV2") {
            let getOverridekey = restrictionsArray.find((singleItem) => {
              if (
                singleItem.restrictionid.toString() == item._id.toString() &&
                singleItem.overrideStatus
              ) {
                return singleItem;
              }
            });
            let commons = [];
            commons = item.teams.filter((x) => teamsArray.includes(x));
            let teamid = [];
            if (item.courtIds.length > 0) {
              let string = "";
              if (commons.length > 1) {
                teamid.push(team1._id, team2._id);
                string = `${team1Reg.registeredName} and ${team2Reg.registeredName} : Venue and Courts custom rule.`;
              }
              if (commons.length == 1) {
                if (commons.includes(teamsArray[0])) {
                  teamid.push(teamsArray[0]);
                  string = `${team1Reg.registeredName} : Venue and Courts custom rule.`;
                }
                if (commons.includes(teamsArray[1])) {
                  teamid.push(teamsArray[1]);
                  string = `${team2Reg.registeredName} : Venue and Courts custom rule.`;
                }
              }
              let status = "pass";
              if (item.courtIds.length > 0) {
                if (!item.courtIds.includes(result.courtid.toString())) {
                  status = "failed";
                }
              }
              restrictionStatus = {
                description: string,
                status: status,
              };
            }

            if (!manualSettings.venueOn && manualAssistantOn) {
              restrictionStatus.status = "pass";
              restrictionStatus.overrideStatus = true;
            }
            if (getOverridekey) {
              restrictionStatus.status = "pass";
              restrictionStatus.overrideStatus = true;
            }
            arr.push({
              updateOne: {
                filter: {
                  eventid: result.eventid,
                  scheduleid: result._id,
                  restrictionid: item._id,
                },
                update: {
                  $set: {
                    ...restrictionStatus,
                    teamid,
                  },
                },
                upsert: true,
              },
            });
          }
        }
      }
    }
    let output = await countBasedRestrictions({
      gameDuration,
      arr,
      condition,
      getGeneralRestricition,
      result,
      teamsArray,
      eventid,
      restrictionStatus,
      affectedGameIds,
      manualAssistantOn,
      manualSettings,
      totalScheduleGames,
      restrictionsArray,
      gridView: "draft",
    });
    arr = output.arr;
    affectedGameIds = output.affectedGameIds;
    if (result.status == "published" && checkDefaultOnly) {
      let forPublsihed = await countBasedRestrictions({
        gameDuration,
        arr,
        getGeneralRestricition,
        result,
        teamsArray,
        eventid,
        restrictionStatus,
        affectedGameIds,
        manualAssistantOn,
        manualSettings,
        totalScheduleGames,
        gridView: "published",
        restrictionsArray,
      });
      arr = forPublsihed.arr;
      affectedGameIds = forPublsihed.affectedGameIds;
    }
    await RestrictionStatusModel.bulkWrite(arr);
    return affectedGameIds;
  } catch (error) {
    logger.error("schedulegamesRestriction.helper.countBasedRestrictions", {
      error,
    });
    return affectedGameIds;
  }
};

const countBasedRestrictions = async ({
  gameDuration,
  arr = [],
  condition = {},
  getGeneralRestricition,
  result,
  teamsArray,
  eventid,
  restrictionStatus = {},
  affectedGameIds = [],
  manualAssistantOn = false,
  manualSettings,
  gridView = "draft",
  totalScheduleGames,
  restrictionsArray,
}) => {
  try {
    if (!totalScheduleGames) {
      totalScheduleGames = await ScheduleGamesModel.find({
        eventid: eventid,
        ...condition,
      })
        .select("_id teams.teamid date status isMoved startTime endTime")
        .sort({ eventid: -1 })
        .lean();
      totalScheduleGames = JSON.parse(JSON.stringify(totalScheduleGames));
      // to filter out games without team ids
      totalScheduleGames = totalScheduleGames.filter(
        (x) => x.teams[0]?.teamid && x.teams[1]?.teamid
      );
      totalScheduleGames = getPerWeekGames({
        givenDate: result.date,
        totalScheduleGames,
      });
    }
    if (!restrictionsArray) {
      restrictionsArray = await RestrictionStatusModel.find({
        scheduleid: result._id,
      })
        .sort({ scheduleid: -1 })
        .lean();
      restrictionsArray = JSON.parse(JSON.stringify(restrictionsArray));
    }

    if (gridView == "draft") {
      totalScheduleGames = totalScheduleGames.filter((game) => !game.isMoved);
    }
    if (gridView == "published") {
      totalScheduleGames = totalScheduleGames.filter(
        (game) => game.status == "published"
      );
    }
    // Targeted numbers of games each team should play per week.
    if (
      getGeneralRestricition.gamesPerWeek &&
      getGeneralRestricition.gamesPerWeek != 0
    ) {
      let weekStatus = perWeekAssistantHepler({
        givenDate: new Date(result.date),
        teamsData: teamsArray,
        perWeekPerTeamRestrictionCount: getGeneralRestricition.gamesPerWeek,
        totalScheduleGames,
        schedule: true,
        gridCheck: false,
      });
      let teamid = [];
      if (weekStatus.pass) {
        const schedIds = [];
        for (let game of weekStatus.games) {
          schedIds.push(game._id);
          affectedGameIds.push(game._id);
        }
        if (weekStatus.teams.includes(teamsArray[0])) {
          teamid.push(teamsArray[0]);
        }
        if (weekStatus.teams.includes(teamsArray[1])) {
          teamid.push(teamsArray[1]);
        }
        arr.push({
          updateMany: {
            filter: {
              eventid: eventid,
              scheduleid: { $in: schedIds },
              restrictionid: getGeneralRestricition._id,
              gscCode: "perWeek",
              overrideStatus: false,
              gridView,
            },
            update: {
              $set: {
                gscCode: "perWeek",
                description:
                  "Targeted numbers of games each team should play per week.",
                status: "failed",
              },
              $addToSet: {
                teamid: { $each: teamid },
              },
            },
          },
        });
      }
      restrictionStatus = {
        description:
          "Targeted numbers of games each team should play per week.",
        status: weekStatus.pass ? "failed" : "pass",
      };
      if (!manualSettings.gamesPerWeekOn && manualAssistantOn) {
        restrictionStatus.status = "pass";
        restrictionStatus.overrideStatus = true;
        teamid = [];
      }
      let getOverridekey = restrictionsArray.find((singleItem) => {
        if (
          singleItem.eventid.toString() == eventid.toString() &&
          singleItem.scheduleid.toString() == result._id.toString() &&
          singleItem.restrictionid.toString() ==
            getGeneralRestricition._id.toString() &&
          singleItem.gscCode == "perWeek" &&
          singleItem.overrideStatus
        ) {
          return singleItem;
        }
      });
      if (getOverridekey) {
        restrictionStatus.description = getOverridekey.description;
        restrictionStatus.status = "pass";
        restrictionStatus.overrideStatus = true;
        teamid = [];
      }
      arr.push({
        updateOne: {
          filter: {
            eventid: eventid,
            scheduleid: result._id,
            gscCode: "perWeek",
            restrictionid: getGeneralRestricition._id,
            gridView,
          },
          update: {
            $set: {
              ...restrictionStatus,
              teamid,
            },
          },
          upsert: true,
        },
      });
    }
    //  "Targeted numbers of games each team should play per day."
    if (
      getGeneralRestricition.gamesPerDay &&
      getGeneralRestricition.gamesPerDay != 0
    ) {
      let teamACounts = totalScheduleGames.filter((item) => {
        if (
          JSON.stringify(new Date(item.date)) ==
            JSON.stringify(new Date(result.date)) &&
          (item.teams[0].teamid == teamsArray[0] ||
            item.teams[1].teamid == teamsArray[0])
        ) {
          return item;
        }
      });

      let teamBCounts = totalScheduleGames.filter((item) => {
        if (
          JSON.stringify(new Date(item.date)) ==
            JSON.stringify(new Date(result.date)) &&
          (item.teams[0].teamid == teamsArray[1] ||
            item.teams[1].teamid == teamsArray[1])
        ) {
          return item;
        }
      });
      let teamid = [];
      if (
        teamACounts.length > getGeneralRestricition.gamesPerDay ||
        teamBCounts.length > getGeneralRestricition.gamesPerDay
      ) {
        let schedIds = [];

        if (teamACounts.length > getGeneralRestricition.gamesPerDay) {
          teamid.push(teamsArray[0]);
          for (let game of teamACounts) {
            schedIds.push(game._id);
            affectedGameIds.push(game._id);
          }
        }
        if (teamBCounts.length > getGeneralRestricition.gamesPerDay) {
          teamid.push(teamsArray[1]);
          for (let game of teamBCounts) {
            schedIds.push(game._id);
            affectedGameIds.push(game._id);
          }
        }
        arr.push({
          updateMany: {
            filter: {
              eventid: eventid,
              scheduleid: { $in: [...schedIds] },
              restrictionid: getGeneralRestricition._id,
              gscCode: "perDay",
              overrideStatus: false,
              gridView,
            },
            update: {
              $set: {
                description:
                  "Targeted numbers of games each team should play per day.",
                status: "failed",
              },
              $addToSet: {
                teamid: { $each: teamid },
              },
            },
          },
        });
      }
      restrictionStatus = {
        status:
          teamACounts.length > getGeneralRestricition.gamesPerDay ||
          teamBCounts.length > getGeneralRestricition.gamesPerDay
            ? "failed"
            : "pass",
        description: "Targeted numbers of games each team should play per day.",
      };
      if (!manualSettings.gamesPerDayOn && manualAssistantOn) {
        restrictionStatus.status = "pass";
        restrictionStatus.overrideStatus = true;
        teamid = [];
      }
      let getOverridekey = restrictionsArray.find((singleItem) => {
        if (
          singleItem.eventid.toString() == eventid.toString() &&
          singleItem.scheduleid.toString() == result._id.toString() &&
          singleItem.restrictionid.toString() ==
            getGeneralRestricition._id.toString() &&
          singleItem.gscCode == "perDay" &&
          singleItem.overrideStatus
        ) {
          return singleItem;
        }
      });
      if (getOverridekey) {
        restrictionStatus.description = getOverridekey.description;
        restrictionStatus.status = "pass";
        restrictionStatus.overrideStatus = true;
        teamid = [];
      }
      arr.push({
        updateOne: {
          filter: {
            eventid: eventid,
            scheduleid: result._id,
            gscCode: "perDay",
            restrictionid: getGeneralRestricition._id,
            gridView,
          },
          update: {
            $set: {
              ...restrictionStatus,
              teamid,
            },
          },
          upsert: true,
        },
      });
    }

    if (!getGeneralRestricition.allowBackToBackOn) {
      let checkSlots = new Set();
      let nextTime = incrementTimeSane(result.gridTimeSlot, gameDuration);
      let prevTime = reduceTime(result.gridTimeSlot, gameDuration);

      checkSlots.add(nextTime);
      checkSlots.add(prevTime);

      const checkPrevious = totalScheduleGames.filter((item) => {
        if (
          JSON.stringify(new Date(item.date)) ==
            JSON.stringify(new Date(result.date)) &&
          (item.teams[0].teamid == result.teams[0].teamid.toString() ||
            item.teams[1].teamid == result.teams[0].teamid.toString() ||
            item.teams[0].teamid == result.teams[1].teamid.toString() ||
            item.teams[1].teamid == result.teams[1].teamid.toString()) &&
          (result.startTime.toLowerCase() == item.endTime.toLowerCase() ||
            result.endTime.toLowerCase() == item.startTime.toLowerCase())
        ) {
          return item;
        }
      });
      let teamid = [];
      const team1Check = checkPrevious.some((item) => {
        return (
          item.teams[0].teamid == result.teams[0].teamid.toString() ||
          item.teams[1].teamid == result.teams[0].teamid.toString()
        );
      });
      if (team1Check) {
        teamid.push(result.teams[0].teamid.toString());
      }
      const team2Check = checkPrevious.some((item) => {
        return (
          item.teams[0].teamid == result.teams[1].teamid.toString() ||
          item.teams[1].teamid == result.teams[1].teamid.toString()
        );
      });
      if (team2Check) {
        teamid.push(result.teams[1].teamid.toString());
      }
      if (checkPrevious.length > 0) {
        const schedIds = checkPrevious.map((x) => {
          affectedGameIds.push(x._id);
          return x._id;
        });
        arr.push({
          updateMany: {
            filter: {
              scheduleid: { $in: schedIds },
              restrictionid: getGeneralRestricition._id,
              gscCode: "b2bGsc",
              overrideStatus: false,
              gridView,
            },
            update: {
              $set: {
                description: `Allow teams to play back-to-back games.`,
                status: "failed",
              },
              $addToSet: {
                teamid: { $each: teamid },
              },
            },
          },
        });
      }
      restrictionStatus = {
        description: `Allow teams to play back-to-back games.`,
        status: checkPrevious.length > 0 ? "failed" : "pass",
      };
      if (!manualSettings.allowBackToBackOn && manualAssistantOn) {
        restrictionStatus.status = "pass";
        restrictionStatus.overrideStatus = true;
        teamid = [];
      }

      let getOverridekey = restrictionsArray.find((singleItem) => {
        if (
          singleItem.eventid.toString() == eventid.toString() &&
          singleItem.scheduleid.toString() == result._id.toString() &&
          singleItem.restrictionid.toString() ==
            getGeneralRestricition._id.toString() &&
          singleItem.gscCode == "b2bGsc" &&
          singleItem.overrideStatus
        ) {
          return singleItem;
        }
      });

      if (getOverridekey) {
        restrictionStatus.description = getOverridekey.description;
        restrictionStatus.status = "pass";
        restrictionStatus.overrideStatus = true;
        teamid = [];
      }
      arr.push({
        updateOne: {
          filter: {
            eventid: result.eventid,
            scheduleid: result._id,
            gscCode: "b2bGsc",
            restrictionid: getGeneralRestricition._id,
            gridView,
          },
          update: {
            $set: {
              ...restrictionStatus,
              teamid,
            },
          },
          upsert: true,
        },
      });
    }

    return {
      arr,
      affectedGameIds,
    };
  } catch (error) {
    logger.error("schedulegamesRestriction.helper.countBasedRestrictions", {
      error,
    });
    return {
      arr,
      affectedGameIds,
    };
  }
};

const checkClubSchoolName = (eachteam, team) => {
  let isEachteamLocalSchoolName = eachteam?.localSchoolName
    ? eachteam?.localSchoolName
    : "";
  let isTeamLocalSchoolName = team?.localSchoolName
    ? team?.localSchoolName
    : "";

  if (eachteam?._id.toString() != team?._id.toString()) {
    if (
      isEachteamLocalSchoolName &&
      isTeamLocalSchoolName &&
      isEachteamLocalSchoolName == isTeamLocalSchoolName
    ) {
      return false;
    } else {
      return true;
    }
  } else {
    return false;
  }
};

module.exports = {
  schedulegameRestrictionsHelper,
  countBasedRestrictions,
  checkClubSchoolName,
};

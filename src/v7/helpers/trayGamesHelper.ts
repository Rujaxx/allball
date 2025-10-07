import EventRegistration from "../modules/eventRegistration/eventRegistration.model";
import mongoose from "mongoose";
import { v4 as uuidV4 } from "uuid";
import { calcGeodistanceLonLat } from "../../common/helpers/geodistance";
import {
    makeDivisionDescriptor,
    makePairName,
  } from "../../common/modules/game/gamePairNames";

import {
    findTeamDetailsForScheduling,
    findTeamDetailsForSchedulingWithVenue,
  } from "../../common/modules/game/gameScheduling";
  
  import logger from "../../../app-config/utills/winston.util";

export const getUnscheduleCount = async (eventid: string) => {
    let filter = {};
    const condition = {
      isDeleted: false,
      event: new mongoose.Types.ObjectId(eventid),
    };
    let divisionBased = await EventRegistration.aggregate([
      {
        $match: { ...condition },
      },
      {
        $lookup: {
          from: "schedulegames",
          localField: "team",
          foreignField: "teams.teamid",
          as: "scheduledgames",
          pipeline: [
            {
              $match: {
                eventid: new mongoose.Types.ObjectId(eventid),
                isMoved: false, // added to remove count of moved games
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "team",
          foreignField: "_id",
          as: "teamDetails",
          let: {
            registeredName: "$registeredName",
          },
          pipeline: [
            {
              $lookup: {
                from: "teamroles",
                localField: "_id",
                foreignField: "teamId",
                as: "coachDetails",
                pipeline: [
                  {
                    $match: {
                      role: "coach",
                      isDeleted: false,
                      status: "Accepted",
                    },
                  },
                  {
                    $project: {
                      profileId: 1,
                    },
                  },
                ],
              },
            },
            {
              $addFields: {
                coach: {
                  $arrayElemAt: ["$coachDetails", 0],
                },
              },
            },
            {
              $project: {
                orgname: "$name",
                name: { $ifNull: ["$$registeredName", "$name"] },
                logo: 1,
                location: 1,
                coachId: {
                  $ifNull: ["$coach.profileId", ""],
                },
                nameOfVenue: {
                  $ifNull: ["$nameOfVenue", ""],
                },
                localSchoolName: {
                  $ifNull: ["$localSchoolName", ""],
                },
                address: 1,
                coordinates: "$location.coordinates",
                distance: {
                  $literal: "-",
                },
                realName: "$name",
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "teamDetails.coachId",
          foreignField: "_id",
          as: "coachData",
          pipeline: [
            {
              $project: {
                name: 1,
                firstName: 1,
                lastName: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$coachData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $unwind: {
          path: "$teamDetails",
        },
      },
      {
        $lookup: {
          from: "divisions",
          localField: "division",
          foreignField: "_id",
          as: "divisionDetail",
          pipeline: [
            {
              $match: filter,
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$divisionDetail",
        },
      },
      {
        $addFields: {
          "teamDetails.division": "$division",
          "teamDetails.divisionDetail": "$divisionDetail",
          "teamDetails.abbr": "$abbr",
          "teamDetails.blockoutDates": { $ifNull: ["$blockoutDates", []] },
          "teamDetails.paid": "$paid",
          "teamDetails.status": "$status",
          "teamDetails.minimumGamePerteam": "$minimumGamePerteam",
          "teamDetails.coachName": {
            $concat: ["$coachData.firstName", " ", "$coachData.lastName"],
          },
          "teamDetails.coachFirstName": {
            $ifNull: ["$coachData.firstName", ""],
          },
          "teamDetails.coachLastName": {
            $ifNull: ["$coachData.lastName", ""],
          },
          "teamDetails.schedulecount": { $size: "$scheduledgames" },
          "teamDetails.coachNotes": { $ifNull: ["$coachNotes", ""] },
          "teamDetails.registeredName": { $ifNull: ["$registeredName", ""] },
          "teamDetails.pendingPairCount": {
            $subtract: ["$minimumGamePerteam", { $size: "$scheduledgames" }],
          },
        },
      },
      {
        $group: {
          _id: "$division",
          teams: { $push: "$teamDetails" },
        },
      },
    ]);
  
    let finalCount = 0;
    divisionBased.forEach((item, _index) => {
      item.teams.forEach((innerItem: any) => {
        if (innerItem?.pendingPairCount > 0) {
          finalCount += innerItem.pendingPairCount;
        }
      });
    });
    return finalCount;
  };
  
  export const getSinglePair = async (
    eventid: any,
    homeTeam: { teamid: { toString: () => any; }; },
    awayTeam: { teamid: { toString: () => any; }; },
    inputCondition = {},
    filter = {},
    venueLocation = []
  ) => {
    try {
      const condition = {
        isDeleted: false,
        event: new mongoose.Types.ObjectId(eventid),
        team: { $in: [homeTeam.teamid, awayTeam.teamid] },
        ...inputCondition,
      };
      const gamesCondition = {
        isMoved: false,
      };
      let divisionBased;
      if (venueLocation.length < 2) {
        divisionBased = await findTeamDetailsForScheduling(
          eventid,
          condition,
          filter,
          gamesCondition
        );
      } else {
        divisionBased = await findTeamDetailsForSchedulingWithVenue(
          eventid,
          condition,
          filter,
          venueLocation,
          gamesCondition
        );
      }
      if (!divisionBased || divisionBased.length < 1) {
        return;
      }
      let opponentTeam;
      let eachteam;
      let minMaxObj: any = {};
      const firstDivisionBasedTeamId = divisionBased[0].teams[0]._id.toString();
      if (divisionBased.length > 1) {
        if (firstDivisionBasedTeamId === homeTeam?.teamid.toString()) {
          eachteam = divisionBased[0].teams[0];
          opponentTeam = divisionBased[1].teams[0];
        }
        if (firstDivisionBasedTeamId === awayTeam?.teamid.toString()) {
          opponentTeam = divisionBased[0].teams[0];
          eachteam = divisionBased[1].teams[0];
        }
      } else {
        if (firstDivisionBasedTeamId === homeTeam?.teamid.toString()) {
          eachteam = divisionBased[0].teams[0];
          opponentTeam = divisionBased[0].teams[1];
        } else {
          eachteam = divisionBased[0].teams[1];
          opponentTeam = divisionBased[0].teams[0];
        }
      }
  
      if (eachteam.specificRestriction.length > 0) {
        minMaxObj[eachteam._id.toString()] = {
          min: eachteam.specificRestriction[0].gamesCountMin,
          max: eachteam.specificRestriction[0].gamesCountMax,
        };
      }
  
      if (opponentTeam.specificRestriction.length > 0) {
        minMaxObj[opponentTeam._id.toString()] = {
          min: opponentTeam.specificRestriction[0].gamesCountMin,
          max: opponentTeam.specificRestriction[0].gamesCountMax,
        };
      }
  
      let loopItereates = await getGameTier(eachteam, 0, minMaxObj);
      eachteam["y"] = loopItereates.gameTier;
      eachteam["yMax"] = loopItereates.max;
  
      let gameTierAnotherTeam = await getGameTier(opponentTeam, 0, minMaxObj);
      opponentTeam["y"] = gameTierAnotherTeam.gameTier;
      opponentTeam["yMax"] = gameTierAnotherTeam.max;
  
      const divName = makeDivisionDescriptor(eachteam.divisionDetail, false) + ": ";
      const uid = uuidV4();
      let obj = {
        type: "MATCH",
        name:
          divName +
          (eachteam.abbr ? eachteam.abbr : eachteam.registeredName) +
          " vs " +
          (opponentTeam.abbr ? opponentTeam.abbr : opponentTeam.registeredName),
        division: eachteam.divisionDetail,
        teams: [eachteam, opponentTeam],
        _id: uid,
        distanceBetweeenTeams: calcGeodistanceLonLat(
          eachteam.location.coordinates,
          opponentTeam.location.coordinates
        ),
        leftTeamPaidStatus: eachteam.paid,
        rightTeamPaidStatus: opponentTeam.paid,
        abbrDiv: makePairName(
          eachteam.divisionDetail,
          opponentTeam.divisionDetail
        ),
      };
      return obj;
    } catch (error) {
      logger.error("getScheduledPairName.getSinglePair: internal error", {
        error,
      });
    }
  };
  
  let getGameTier = async (eachteam: { hasOwnProperty: (arg0: string) => any; minimumGamePerteam: number; _id: string | number; }, minimumGamesPerTeam: number, minMaxObj: any) => {
    let gameTier = 0;
    if (
      eachteam.hasOwnProperty("minimumGamePerteam") &&
      eachteam.minimumGamePerteam
    ) {
      gameTier = eachteam.minimumGamePerteam;
    } else {
      // get old value when we do not have new key added in team registration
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
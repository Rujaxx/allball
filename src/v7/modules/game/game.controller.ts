import { isValidObjectId } from "mongoose";
import GameModel from "../game/game.model";
import EventRegistration from "../eventRegistration/eventRegistration.model";
import SpecificRestrictionModel from "../eventSchedule/specificRestrictions.model";
import ScheduleGamesModel from "../schedulegames/schedulegames.model";
import GeneralRestriction from "../eventSchedule/generalRestriction.model";
import EventModel from "../event/event.model";
import VenueModel from "../venue/venue.model";
import CourtModel from "../court/court.model";
import VideoModel from "../scoreboard/video.model.js";
import staffRequirements from "../schedulegames/staffRequirements.model";
import RestrictionStatusModel from "../schedulegames/restrictionmodule/restrictionStatus.model";
import mongoose from "mongoose";
import { sendResponse } from "../../helpers/requestHandler.helper";
import GameRSVP from "../staff/scheduleGameStaffRSVP";
import StaffGamePay from "../staff/staffPay.model";
const readXlsxFile = require("read-excel-file/node");
import fs from "fs";
import GAME_DATA from "../../seeder/game.seeder";
import { runWorker } from "../../utils/runworker";
import {
  WORKER_THREADS_HANDLER,
  exportExcelHeader,
} from "../../config/constants";
import {
  checkLiveStreamChannelStatus,
  getLiveGamesForAllVersions,
  pipelineForLiveStreamWebApp,
  lookupForLiveStreamVideos,
} from "../../helpers/livestream.helper";
import path from "path";
import { getGameById } from "../../../common/modules/game/game.helper";
import { schedulegame } from "../../helpers/importGames";
import { GameEmitter } from "../../sockets/gamesocket";
import { uploadDocument } from "../../helpers/upload.helper";
import moment from "moment";
import UserModel from "../userAuth/user.model";
import EventScheduleImports from "../eventSchedule/eventScheduleImports.model";

import {
  findTeamDetailsForScheduling,
  findTeamDetailsForSchedulingWithVenue,
} from "../../../common/modules/game/gameScheduling";
import { getSinglePair } from "../../helpers/trayGamesHelper";

import logger from "../../utils/winston.util";
import Stream from "stream";
import ExcelJs from "exceljs";
import AWS from "aws-sdk";
import {
  S3_ACCESS_KEY,
  S3_BUCKET_REGION,
  S3_BUCKET,
  S3_SECRET_ACCESS_KEY,
} from "../../config/s3.config";

import { Response, NextFunction } from "express";

import { ValidatedRequest } from "../../routes";

AWS.config.update({
  accessKeyId: S3_ACCESS_KEY,
  secretAccessKey: S3_SECRET_ACCESS_KEY,
  region: S3_BUCKET_REGION,
});

import S3 from "aws-sdk/clients/s3";
const s3 = new S3({
  accessKeyId: S3_ACCESS_KEY, // your AWS access id
  secretAccessKey: S3_SECRET_ACCESS_KEY, // your AWS access key
});
/**
 * @method seederSaveEventData
 * @description Save event into application
 * @returns {Object}
 */

export const seederSaveGameData = async () => {
  try {
    const gameData = await GameModel.countDocuments();
    if (gameData == 0) {
      await GameModel.create(GAME_DATA);
    }
  } catch (error) {
    logger.error("game.controller.seederSaveGameData: internal error", {
      error,
    });
  }
};

let wait = async () => {
  // eslint-disable-next-line no-unused-vars
  return new Promise<void>((resolve, reject) => {
    setTimeout(() => {
      resolve();
    }, 500);
  });
};

function parseTimeSlot(timeSlot: Date) {
  let formated = timeSlot.toISOString().split("T")[1];
  let formatteddata = moment(formated, "hh:mm a");
  return moment(formatteddata).format("hh:mm a");
}

// this handler will read excel file after uploading excel and import games
export const importGames = async (req: ValidatedRequest, res: Response) => {
  try {
    // file should be uploaded, it must not be empty
    if (!req.files) {
      return sendResponse(res, false, 400, "No files were uploaded.");
    }

    // check extension and only excel file is acceptable
    const file = req.files.excelGameImport;
    const extensionName = file.name.substr(file.name.length - 5);
    const allowedExtension = [".xlsx"];
    if (!allowedExtension.includes(extensionName)) {
      return sendResponse(res, false, 422, "Only excel file is acceptable");
    }

    const folder_path = path.join(__dirname, "../../../../public/importExcel/");
    const uploadedfile = await uploadDocument(req, res, file, folder_path);

    let fileName = uploadedfile[0];
    const userId = req.user.id;
    let eventId = req.params.event;
    let rows: any;
    let importResult = [];
    let userOrganization = await UserModel.findById(userId)
      .select("organizationid")
      .lean();
    // read and convert excel data into json format by given schema in constant file
    if (uploadedfile.length > 0) {
      let filePath = path.join(
        __dirname,
        `../../../../public/importExcel/${fileName}`
      );
      await wait();
      const headers = [
        "venue",
        "court",
        "date",
        "time",
        "hometeam",
        "awayteam",
        "homeexhibition",
        "awayexhibition",
      ];
      rows = await readXlsxFile(await fs.createReadStream(filePath), {});
      if (rows.length <= 1) {
        logger.info(
          "importGames: no games in spreadsheet; responding with 404"
        );
        return sendResponse(
          res,
          false,
          404,
          "There are no games to import on the uploaded file.",
          rows
        );
      }

      const results = rows[0].slice(0, 6).filter((element: any) => {
        return element === null;
      });
      if (results.length > 0) {
        return sendResponse(
          res,
          false,
          404,
          "Either data is missing or incorrect.",
          rows
        );
      }
      let isHeaderFailed = false;
      // check first if headers given are not matched to predefined headers along with
      let failedHeaders = rows[0]
        .slice(0, 6)
        .map((x: string, index: number) => {
          if (
            !headers.includes(x.toLowerCase()) ||
            headers[index].toLowerCase() != x.toLowerCase()
          ) {
            return index + 1;
          }
        })
        .filter((x: string) => x);

      if (failedHeaders.length > 0) {
        logger.info(
          `importGames: invalid headers in spreadsheet: ${failedHeaders}`
        );
        for (let x = 1; x < rows.length; x++) {
          rows[x] = createImportObj(rows[x]);
          let homeTeam = rows[x].teams.homeTeam;
          let awayTeam = rows[x].teams.awayTeam;
          rows[x]["homeTeam"] = homeTeam;
          rows[x]["awayTeam"] = awayTeam;
          rows[x]["timeslot"] =
            moment(rows[x].time, "YYYY-MM-DD").isValid() == true
              ? parseTimeSlot(rows[x].time)
              : rows[x].time;
          rows[x].status = "fail";
          let validationValue: string[] = [];
          failedHeaders.forEach((item: string) =>
            validationValue.push(`[unrecognized header ${item}]`)
          );
          rows[
            x
          ].comments = `Unrecognized header(s) are in file: ${validationValue.join(
            ","
          )}`;
          importResult.push(rows[x]);
        }
        isHeaderFailed = true;
        unrecorganisedResultsCallBack(
          file.name,
          rows,
          importResult,
          rows.length - 1,
          0,
          rows.length - 1,
          userId,
          eventId,
          isHeaderFailed
        );
      } else {
        // if no errors found while reading data then we execute one by one in loop
        importGameCallback(
          rows,
          userId,
          eventId,
          userOrganization.organizationid,
          file.name,
        );
      }
    }
    return sendResponse(res, true, 200, "Matches scheduled successfully.");
  } catch (error) {
    logger.error("game.controller.importGames: internal error", {
      error,
    });
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

async function unrecorganisedResultsCallBack(
  fileName: any,
  importBody: any,
  resultBody: any[],
  recordCount: number,
  successCount: number,
  failedCount: number,
  userId: any,
  eventId: string,
  isHeaderFailed: boolean
) {
  await importResults(
    fileName,
    importBody,
    resultBody,
    recordCount,
    successCount,
    failedCount,
    userId,
    eventId,
    isHeaderFailed
  );
}
function createImportObj(element: any) {
  let obj: any = {};
  let emptyColumns: string[] = [];
  if (element[0] == null) {
    emptyColumns.push("venue");
  }
  if (element[1] == null) {
    emptyColumns.push("court");
  }
  if (element[2] == null) {
    emptyColumns.push("date");
  }
  if (element[3] == null) {
    emptyColumns.push("time");
  }
  if (element[4] == null) {
    emptyColumns.push("homeTeam");
  }
  if (element[5] == null) {
    emptyColumns.push("awayTeam");
  }
  obj["venue"] = element[0];
  obj["court"] = element[1];
  obj["date"] = element[2];
  obj["time"] = element[3];
  obj["teams"] = {
    homeTeam: element[4],
    awayTeam: element[5],
  };
  obj["homeExhibition"] = element[6];
  obj["awayExhibition"] = element[7];
  obj["emptyColumns"] = emptyColumns;
  return obj;
}

async function importGameCallback(
  rows: any[],
  userId: any,
  eventId: string,
  organizationid: any,
  fileName: any
) {
  try {
    let eventDetail = await EventModel.findById(eventId).lean();

    let data = [];
    let errorData = [];
    let importResult = [];
    let successCount = 0;
    let failCount = 0;
    for (let x = 1; x < rows.length; x++) {
      rows[x] = createImportObj(rows[x]);
      let homeTeam = rows[x].teams.homeTeam;
      let awayTeam = rows[x].teams.awayTeam;
      rows[x].teams = [homeTeam, awayTeam];
      let result: any = await schedulegame(
        rows[x],
        eventId,
        userId,
        eventDetail,
        organizationid
      );
      // eslint-disable-next-line no-prototype-builtins
      if (result.hasOwnProperty("result") && !result.error) {
        data.push(result.result);
        rows[x].status = "success";
        successCount++;
      } else {
        // eslint-disable-next-line no-console
        console.log("error while executing", result.message);
        errorData.push({ error: result.message, row: x });
        rows[x].status = "fail";
        rows[x].comments = result.message;
        failCount++;
      }
      rows[x]["homeTeam"] = homeTeam;
      rows[x]["awayTeam"] = awayTeam;
      importResult.push(rows[x]);
      if (successCount % 10 == 0) {
        GameEmitter(data, "scheduledgame", userId, eventId);
        data = [];
      }
    }

    GameEmitter(data, "scheduledgame", userId, eventId);
    GameEmitter(errorData, "importGamesError", userId, eventId);
    let isHeaderFailed = false;
    await importResults(
      fileName,
      rows,
      importResult,
      rows.length - 1,
      successCount,
      failCount,
      userId,
      eventId,
      isHeaderFailed
    );

  } catch (error) {
    if (logger && logger.error) {
      logger.error("game.controller.importGameCallback: internal error", {
        error,
      });
    } else {
      console.log("game controller error", error);
    }
    return error;
  }
}

async function importResults(
  fileName: any,
  importBody: any[],
  resultBody: any[],
  recordCount: number,
  successCount: number,
  failedCount: number,
  userId: any,
  eventId: string,
  isHeaderFailed: boolean
) {
  try {
    let headers = exportExcelHeader.importHeaders;
    if (isHeaderFailed) {
      headers = [
        { header: importBody[0][0], key: "venue", width: 30 },
        { header: importBody[0][1], key: "court", width: 30 },
        { header: importBody[0][2], key: "date", width: 30 },
        { header: importBody[0][3], key: "timeslot", width: 30 },
        { header: importBody[0][4], key: "homeTeam", width: 30 },
        { header: importBody[0][5], key: "awayTeam", width: 20 },
        { header: "result", key: "status", width: 30 },
        { header: "comments", key: "comments", width: 50 },
      ];
    }

    const stream = new Stream.PassThrough();
    const workbook = new ExcelJs.stream.xlsx.WorkbookWriter({ stream: stream });

    // The rows of the import file might have IDs instead of record names
    // Since this import file is intended to be read by humans, we want to convert the IDs to names if possible

    // Extract all record IDs from the uploaded data
    let venueMap: { [key: string]: string | null } = {};
    let courtMap: { [key: string]: string | null } = {};
    let teamMap: { [key: string]: string | null } = {};
    resultBody.forEach(row => {
      if (isValidObjectId(row.venue)) {
        venueMap[row.venue] = null;
      }
      if (isValidObjectId(row.court)) {
        courtMap[row.court] = null;
      }
      if (isValidObjectId(row.homeTeam)) {
        teamMap[row.homeTeam] = null;
      }
      if (isValidObjectId(row.awayTeam)) {
        teamMap[row.awayTeam] = null;
      }
    });

    // Query the records that go with those IDs
    const venueData = await VenueModel.find(
      {
        _id: { $in: Object.keys(venueMap) }
      },
      "_id venueName"
    ).lean();
    const courtData = await CourtModel.find(
      {
        _id: { $in: Object.keys(courtMap) }
      },
      "_id courtName"
    ).lean();
    const teamData = await EventRegistration.find(
      {
        event: eventId,
        team: { $in: Object.keys(teamMap) }
      },
      "team registeredName"
    ).lean();

    // Use record data to populate maps with record names
    venueData.forEach((venue: any) => {
      venueMap[venue._id] = venue.venueName;
    });
    courtData.forEach((court: any) => {
      courtMap[court._id] = court.courtName;
    });
    teamData.forEach((team: any) => {
      teamMap[team.team] = team.registeredName;
    });

    // Define worksheet
    const worksheet = workbook.addWorksheet("importResults");
    worksheet.columns = headers;

    // Add data rows
    for (const rowToAdd of resultBody) {
      // If a value is a valid object ID and we know the name, replace ID with name
      if (
        isValidObjectId(rowToAdd.venue) &&
        venueMap[rowToAdd.venue]
      ) {
        rowToAdd.venue = venueMap[rowToAdd.venue];
      }
      if (
        isValidObjectId(rowToAdd.court) &&
        courtMap[rowToAdd.court]
      ) {
        rowToAdd.court = courtMap[rowToAdd.court];
      }
      if (
        isValidObjectId(rowToAdd.homeTeam) &&
        teamMap[rowToAdd.homeTeam]
      ) {
        rowToAdd.homeTeam = teamMap[rowToAdd.homeTeam];
      }
      if (
        isValidObjectId(rowToAdd.awayTeam) &&
        teamMap[rowToAdd.awayTeam]
      ) {
        rowToAdd.awayTeam = teamMap[rowToAdd.awayTeam];
      }

      // Add the new row to the worksheet
      worksheet.addRow(rowToAdd).commit();
    }
    worksheet.commit();

    workbook.commit();
    let s3FolderName = "importGames";
    let file = "importResult" + "/" + Date.now() + ".xlsx";
    // Upload to s3
    const key = `${s3FolderName}/${file}`;
    const params = {
      Bucket: `${S3_BUCKET}`,
      Key: key,
      Region: S3_BUCKET_REGION,
      Body: stream,
    };
    const uploaded = await s3.upload(params).promise();
    let url = uploaded.Location;
    let obj = {
      eventId: eventId,
      fileName: fileName,
      importBody: importBody,
      resultBody: url,
      recordCount: recordCount,
      successCount: successCount,
      failedCount: failedCount,
      createdBy: userId,
    };
    await EventScheduleImports.create(obj);
    GameEmitter(null, "stopImportAutoFill", userId, eventId);
    return true;
  } catch (error) {
    logger.error("game.controller.importResults: internal error", {
      error,
    });
    return error;
  }
}

export const addGame = async (req: ValidatedRequest, res: Response) => {
  try {
    let newGame = await new GameModel(req.body);
    const saveGame = await newGame.save();

    return sendResponse(res, true, 200, "Game added successfully.", saveGame);
  } catch (error) {
    logger.error("game.controller.addGame: internal error", {
      error,
    });
    return sendResponse(res, true, 500, "Internal server error.", error);
  }
};

export const getGameWithDetail = (withDetail: boolean) => async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const game = await getGameById(req.params.id, withDetail);
    if (!game) {
      return sendResponse(res, false, 404, "Not Found");
    }
    return sendResponse(res, true, 200, "OK", game);
  } catch (error) {
    next(error);
  }
};

export const getGame = getGameWithDetail(false);
export const getGameDetail = getGameWithDetail(true);

export const matchTeams = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let final: any = await pairup(req.params.event, req);
    return sendResponse(
      res,
      true,
      200,
      "Pairs created successfully.",
      final.final,
      final.finalCount
    );
  } catch (error) {
    logger.error("game.controller.matchTeams: internal error", {
      error,
    });
    next(error);
  }
};

export const pairup = async (eventid: string, req: ValidatedRequest) => {
  try {
    const condition: mongoose.FilterQuery<any> = {
      isDeleted: false,
    };
    const findCustomPairsCondition: any = {
      status: "published",
      isMoved: true,
      gameId: { $exists: false }, // added to remove tournament games pairup api
    };
    eventid
      ? (condition.event = findCustomPairsCondition.eventid =
        new mongoose.Types.ObjectId(eventid))
      : {};
    if(req.query.team){
      const getDivision = await EventRegistration.findOne({event:eventid,team:req.query.team}).lean()
      if(!getDivision){
        logger.error("game.controller.pairup: Incorrect team query param");
        return { final:[], finalCount: 0 };
      }
      if(req.query.division){
        req.query.division = req.query.division + "," + getDivision.division.toString()
      }else{
        req.query.division = getDivision.division.toString()
      }
    }
    let divisionsArr: string[] | mongoose.Types.ObjectId[] = [];
    if (req.query.division) {
      divisionsArr = (req.query.division as string).split(",");
      divisionsArr = divisionsArr.map((x: string) => new mongoose.Types.ObjectId(x));
    }
    divisionsArr.length > 0
      ? (condition.division =
        findCustomPairsCondition.divisionid =
        findCustomPairsCondition.awayDivisionid =
        { $in: divisionsArr })
      : {};

    let filter: mongoose.FilterQuery<any> = {};
    req.query.gender
      ? (filter.gender =
        (req.query.gender as string).charAt(0).toUpperCase() + (req.query.gender as string).slice(1))
      : {};

    req.query.status ? (condition.status = req.query.status) : {};

    let event = await EventModel.findById(eventid).lean();
    if (!event) {
      throw new Error("Event not found.");
    }
    let gamesCondition: mongoose.FilterQuery<any> = {
      isMoved: false,
    };
    if (req.query.mode == "published") {
      gamesCondition = {
        status: "published",
      };
    }
    const { minNumberOfGamesPerTeam } = event;
    let venue;
    if (req.query.venueid) {
      venue = await VenueModel.findById(req.query.venueid).lean();
    }

    let divisionBased;
    let venueLocation = [];
    if (venue) {
      venueLocation = venue.venueLocation.coordinates;
      if (venueLocation.length < 2) {
        throw new Error("Venue location coordinates not added.");
      }
      divisionBased = await findTeamDetailsForSchedulingWithVenue(
        eventid,
        condition,
        filter,
        venueLocation,
        gamesCondition
      );
    } else {
      divisionBased = await findTeamDetailsForScheduling(
        eventid,
        condition,
        filter,
        gamesCondition
      );
    }
    let avoidMatch: any = await SpecificRestrictionModel.find({
      isDeleted: false,
      restriction: { $in: ["matchup", "matchupsV2"] },
      event: eventid,
    }).lean();

    let gamesrestrictions = await SpecificRestrictionModel.find({
      isDeleted: false,
      restriction: { $in: ["games", "gamesV2"] },
      event: eventid,
    }).lean();

    let dateTimeRestrictions = await SpecificRestrictionModel.find({
      isDeleted: false,
      restriction: { $in: ["dateTime", "availabilityV2"] },
      event: eventid,
    }).lean();

    let venueRestrictions = await SpecificRestrictionModel.find({
      isDeleted: false,
      restriction: { $in: ["venue", "venueV2"] },
      event: eventid,
    }).lean();

    let restriction = await GeneralRestriction.findOne({
      event: eventid,
    }).lean();
    let customPairs: any | any[] = [];
    let manualPairUp = [];
    if (req.query.mode != "published") {
      let findCustomPairs = await ScheduleGamesModel.aggregate([
        {
          $match: findCustomPairsCondition,
        },
        {
          $lookup: {
            from: "schedulegames",
            foreignField: "previousPublishedGameId",
            localField: "_id",
            as: "publishedDraftGames",
          },
        },
        {
          $match: {
            publishedDraftGames: [],
          },
        },
      ]);
      for (let game of findCustomPairs) {
        let getPair = await getSinglePair(
          game.eventid,
          game.teams[0],
          game.teams[1],
          condition,
          filter,
          venueLocation
        );
        if (getPair) {
          if (game.isPairUp) {
            customPairs.push(getPair);
          } else {
            manualPairUp.push(getPair);
          }
        }
        let getTeamsArray = [
          game.teams[0].teamid.toString(),
          game.teams[1].teamid.toString(),
        ];

        if (
          game.latestEdit &&
          (!getTeamsArray.includes(
            game.latestEdit.teams[0].teamid.toString()
          ) ||
            !getTeamsArray.includes(game.latestEdit.teams[1].teamid.toString()))
        ) {
          if (game.latestEdit.isPairUp) {
            customPairs.push(getPair);
          } else {
            let newPair = await getSinglePair(
              game.eventid,
              game.latestEdit.teams[0],
              game.latestEdit.teams[1],
              condition,
              filter,
              venueLocation
            );
            if (newPair) {
              manualPairUp.push(newPair);
            }
          }
        }
      }
    }
    let scheduledGames: any = await ScheduleGamesModel.find({
      eventid: eventid,
      ...gamesCondition,
    }).lean();
    if (customPairs.length > 0) {
      scheduledGames = await ScheduleGamesModel.find({
        eventid: eventid,
        // ...gamesCondition,
      }).lean();
    }
    customPairs = JSON.stringify(customPairs);
    scheduledGames = JSON.stringify(scheduledGames);
    avoidMatch = JSON.stringify(avoidMatch);
    let arr = JSON.stringify(divisionBased);
    let eventGeneralRestriction = JSON.stringify(restriction);
    let dateTime = JSON.stringify(dateTimeRestrictions);
    let venueRestriction = JSON.stringify(venueRestrictions);
    let final = await runWorker(WORKER_THREADS_HANDLER.generateMatchups, {
      avoidMatch: avoidMatch,
      teams: arr,
      gamesrestrictions: JSON.stringify(gamesrestrictions),
      games: scheduledGames,
      minNumberOfGamesPerTeam: minNumberOfGamesPerTeam,
      opponents: eventGeneralRestriction,
      dateTime: dateTime,
      venueRestrictions: venueRestriction,
      customPairs: customPairs,
      query: req.query
    });

    final = manualPairUp.concat(final);
    // team count
    let finalCount = 0;
    // eslint-disable-next-line no-unused-vars
    divisionBased.forEach((item: any, index: number) => {
      item.teams.forEach((innerItem: any) => {
        if (innerItem?.pendingPairCount > 0) {
          finalCount += innerItem.pendingPairCount;
        }
      });
    });
    // check if team filter is given
    let isTeamFound = true;
    let isCoachFound = true;
    if (req.query.team && final.length > 0) {
      for (let x of final) {
        if (
          x.teams[0]._id == req.query.team ||
          x.teams[1]._id == req.query.team
        ) {
          if (x.teams[0]._id == req.query.team) {
            if (x.teams[0].pendingPairCount > 0) {
              finalCount = x.teams[0].pendingPairCount;
            } else {
              finalCount = 0;
            }
          }
          if (x.teams[1]._id == req.query.team) {
            if (x.teams[1].pendingPairCount > 0) {
              finalCount = x.teams[1].pendingPairCount;
            } else {
              finalCount = 0;
            }
          }
        } else {
          isTeamFound = false;
        }
      }
    }

    // if final data array coming from worker thread
    // is zero OR team not found in above calculation
    // then run below condition when isTteamFound is false
    if ((req.query.team && final.length == 0) || !isTeamFound) {
      let getUnscheduledCount = await EventRegistration.aggregate([
        {
          $match: {
            team: new mongoose.Types.ObjectId(req.query.team as string),
            event: new mongoose.Types.ObjectId(eventid),
          },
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
                  ...gamesCondition,
                },
              },
            ],
          },
        },
        {
          $addFields: {
            pendingPairCount: {
              $subtract: ["$minimumGamePerteam", { $size: "$scheduledgames" }],
            },
          },
        },
        {
          $project: {
            pendingPairCount: 1,
          },
        },
      ]);
      finalCount =
        getUnscheduledCount[0].pendingPairCount > 0
          ? getUnscheduledCount[0].pendingPairCount
          : 0;
    }

    // check if coach filter is given now we have to check for all filters at ones
    if (req.query.coachId && final.length > 0) {  
      finalCount = 0;
      for (let x of final) {
        if (
          x.teams[0].coachId == req.query.coachId ||
          x.teams[1].coachId == req.query.coachId
        ) {
          //if we have team Query as well with coach filter then we have to check both at once
          if (req.query.team) {
            if (
              x.teams[0].coachId == req.query.coachId &&
              x.teams[0]._id == req.query.team
            ) {
              if (x.teams[0].pendingPairCount > 0) {
                finalCount = x.teams[0].pendingPairCount;
              } else {
                finalCount = 0;
              }
            }
            if (
              x.teams[1].coachId == req.query.coachId &&
              x.teams[1]._id == req.query.team
            ) {
              if (x.teams[1].pendingPairCount > 0) {
                finalCount = x.teams[1].pendingPairCount;
              } else {
                finalCount = 0;
              }
            }
          } else {
            isCoachFound = false;
          }
        } else {
          isCoachFound = false;
        }
      }
    }

    // if final data array coming from worker thread
    // is zero OR Coach not found in above calculation
    // then run below condition when CoachFound is false
    if ((req.query.coachId && final.length == 0) || !isCoachFound) {
      let coachFilter: mongoose.FilterQuery<any> = {};
      coachFilter["coachDetails.profileId"] = new mongoose.Types.ObjectId(
        req.query.coachId as string
      );
      let eventIds = [new mongoose.Types.ObjectId(eventid)];
      condition.event = { $in: eventIds };
      const teams = await EventRegistration.aggregate([
        {
          $match: { ...condition },
        },
        {
          $lookup: {
            from: "teams",
            localField: "team",
            foreignField: "_id",
            as: "teamDetails",
          },
        },
        {
          $replaceRoot: {
            newRoot: {
              $mergeObjects: [
                {
                  $arrayElemAt: ["$teamDetails", 0],
                },
                "$$ROOT",
              ],
            },
          },
        },
        {
          $lookup: {
            from: "teamroles",
            localField: "team",
            foreignField: "teamId",
            as: "players",
            pipeline: [
              {
                $match: {
                  role: "player",
                  isDeleted: false,
                },
              },
              {
                $addFields: {
                  acceptedCount: {
                    $cond: {
                      if: {
                        $eq: ["$status", "Accepted"],
                      },
                      then: 1,
                      else: 0,
                    },
                  },
                  pendingCount: {
                    $cond: {
                      if: {
                        $and: [
                          {
                            $eq: ["$status", "Pending"],
                          },
                          {
                            $eq: ["$inviteToAllBall", true],
                          },
                        ],
                      },
                      then: 1,
                      else: 0,
                    },
                  },
                  notInvitedCount: {
                    $cond: {
                      if: {
                        $and: [
                          {
                            $eq: ["$status", "Pending"],
                          },
                          {
                            $eq: ["$inviteToAllBall", false],
                          },
                        ],
                      },
                      then: 1,
                      else: 0,
                    },
                  },
                },
              },
            ],
          },
        },
        {
          $lookup: {
            from: "teamroles",
            localField: "team",
            foreignField: "teamId",
            as: "coaches",
            pipeline: [
              {
                $match: {
                  $or: [
                    {
                      role: "coach",
                    },
                    {
                      role: "assistantCoach",
                    },
                  ],
                  isDeleted: false,
                },
              },
              {
                $addFields: {
                  acceptedCount: {
                    $cond: {
                      if: {
                        $eq: ["$status", "Accepted"],
                      },
                      then: 1,
                      else: 0,
                    },
                  },
                  pendingCount: {
                    $cond: {
                      if: {
                        $and: [
                          {
                            $eq: ["$status", "Pending"],
                          },
                          {
                            $eq: ["$inviteToAllBall", true],
                          },
                        ],
                      },
                      then: 1,
                      else: 0,
                    },
                  },
                  notInvitedCount: {
                    $cond: {
                      if: {
                        $and: [
                          {
                            $eq: ["$status", "Pending"],
                          },
                          {
                            $eq: ["$inviteToAllBall", false],
                          },
                        ],
                      },
                      then: 1,
                      else: 0,
                    },
                  },
                },
              },
            ],
          },
        },
        {
          $lookup: {
            from: "teamroles",
            localField: "team",
            foreignField: "teamId",
            as: "fans",
            pipeline: [
              {
                $match: {
                  $and: [
                    {
                      role: {
                        $ne: "coach",
                      },
                    },
                    {
                      role: {
                        $ne: "assistantCoach",
                      },
                    },
                    {
                      role: {
                        $ne: "player",
                      },
                    },
                    {
                      role: {
                        $ne: "guestPlayer",
                      },
                    },
                    {
                      isDeleted: false,
                    },
                  ],
                },
              },
              {
                $addFields: {
                  acceptedCount: {
                    $cond: {
                      if: {
                        $eq: ["$status", "Accepted"],
                      },
                      then: 1,
                      else: 0,
                    },
                  },
                  pendingCount: {
                    $cond: {
                      if: {
                        $and: [
                          {
                            $eq: ["$status", "Pending"],
                          },
                          {
                            $eq: ["$inviteToAllBall", true],
                          },
                        ],
                      },
                      then: 1,
                      else: 0,
                    },
                  },
                  notInvitedCount: {
                    $cond: {
                      if: {
                        $and: [
                          {
                            $eq: ["$status", "Pending"],
                          },
                          {
                            $eq: ["$inviteToAllBall", false],
                          },
                        ],
                      },
                      then: 1,
                      else: 0,
                    },
                  },
                },
              },
            ],
          },
        },
        {
          $lookup: {
            from: "teamroles",
            localField: "team",
            foreignField: "teamId",
            as: "acceptedCoach",
            pipeline: [
              {
                $match: {
                  status: {
                    $in: ["Accepted"],
                  },
                  isDeleted: false,
                  role: "coach",
                },
              },
            ],
          },
        },
        {
          $addFields: {
            coachDetails: {
              $arrayElemAt: ["$acceptedCoach", 0],
            },
          },
        },
        {
          $lookup: {
            from: "profiles",
            localField: "coachDetails.profileId",
            foreignField: "_id",
            as: "coachData",
          },
        },
        {
          $addFields: {
            coachData: {
              $arrayElemAt: ["$coachData", 0],
            },
          },
        },
        {
          $lookup: {
            from: "teamroles",
            localField: "team",
            foreignField: "teamId",
            as: "pendingCoach",
            pipeline: [
              {
                $match: {
                  status: {
                    $in: ["Pending"],
                  },
                  isDeleted: false,
                  role: "coach",
                },
              },
            ],
          },
        },
        {
          $addFields: {
            pendingCoachDetails: {
              $last: "$pendingCoach",
            },
          },
        },
        {
          $lookup: {
            from: "profiles",
            localField: "pendingCoachDetails.profileId",
            foreignField: "_id",
            as: "pendingCoachData",
          },
        },
        {
          $addFields: {
            pendingCoachData: {
              $arrayElemAt: ["$pendingCoachData", 0],
            },
          },
        },
        {
          $lookup: {
            from: "events",
            localField: "event",
            foreignField: "_id",
            as: "result",
          },
        },
        {
          $lookup: {
            from: "divisions",
            localField: "division",
            foreignField: "_id",
            as: "divisionDetails",
            pipeline: [
              {
                $match: filter,
              },
            ],
          },
        },
        {
          $lookup: {
            from: "profiles",
            localField: "coaches.profileId",
            foreignField: "_id",
            as: "coachArr",
          },
        },
        {
          $addFields: {
            coach: {
              $arrayElemAt: ["$coachArr", 0],
            },
          },
        },
        {
          $match: { ...coachFilter },
        },
        {
          $unwind: {
            path: "$divisionDetails",
          },
        },
        {
          $unwind: {
            path: "$result",
          },
        },
        {
          $lookup: {
            from: "profiles",
            localField: "createdBy",
            foreignField: "_id",
            as: "registeredByDetail",
            pipeline: [
              {
                $lookup: {
                  from: "users",
                  localField: "accountId",
                  foreignField: "_id",
                  as: "accountData",
                },
              },
              {
                $unwind: {
                  path: "$accountData",
                  preserveNullAndEmptyArrays: false,
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$registeredByDetail",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $lookup: {
            from: "teamroles",
            let: {
              createdBy: "$createdBy",
              teamId: "$team",
            },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $eq: ["$profileId", "$$createdBy"],
                      },
                      {
                        $eq: ["$teamId", "$$teamId"],
                      },
                      {
                        $eq: ["$isDeleted", false],
                      },
                    ],
                  },
                },
              },
              {
                $project: {
                  role: 1,
                },
              },
            ],
            as: "registeredByTeamRoles",
          },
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
                  ...gamesCondition,
                },
              },
            ],
          },
        },
        {
          $addFields: {
            pendingPairCount: {
              $subtract: [
                "$minimumGamePerteam",
                {
                  $size: "$scheduledgames",
                },
              ],
            },
          },
        },
        {
          $project: {
            pendingPairCount: 1,
          },
        },
        {
          $sort: {
            lowerName: 1,
          },
        },
      ]);
      if (teams.length > 0) {
        finalCount = 0;
        for (let team of teams) {
          finalCount += team.pendingPairCount > 0 ? team.pendingPairCount : 0;
        }
      } else {
        finalCount = 0;
      }
    }
    return { final, finalCount: finalCount };
  } catch (error: any) {
    logger.error("game.controller.pairup: internal error", { error });
    return new Error(error.message);
  }
};



export const dbPairedMatches = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const condition: mongoose.FilterQuery<any> = {
      isDeleted: false,
    };
    req.params.event
      ? (condition.event = new mongoose.Types.ObjectId(req.params.event))
      : {};
    req.query.division
      ? (condition.division = new mongoose.Types.ObjectId(req.query.division as string))
      : {};
    req.query.gender ? (condition.gender = req.query.gender) : {};
    req.query.status ? (condition.status = req.query.status) : {};
    let event = await EventModel.findById(req.params.event).lean();
    if (!event) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    const { minNumberOfGamesPerTeam } = event;
    let venue;
    if (req.query.venueid) {
      venue = await VenueModel.findById(req.query.venueid);
    }
    let venueLocation = [];
    if (venue) {
      // eslint-disable-next-line no-unused-vars
      venueLocation = venue.venueLocation.coordinates;
    }
    let divisionBased;
    if (!venue) {
      divisionBased = await EventRegistration.aggregate([
        {
          $match: { ...condition },
        },
        {
          $lookup: {
            from: "teams",
            localField: "team",
            foreignField: "_id",
            as: "teamDetails",
            pipeline: [
              {
                $project: {
                  name: 1,
                  logo: 1,
                  location: 1,
                  nameOfVenue: { $ifNull: ["$nameOfVenue", ""] },
                  localSchoolName: { $ifNull: ["$localSchoolName", ""] },
                  address: 1,
                  coordinates: "$location.coordinates",
                  distance: { $literal: "-" },
                },
              },
            ],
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
            "teamDetails.paid": "$paid",
            "teamDetails.status": "$status",
          },
        },
        {
          $group: {
            _id: "$division",
            teams: { $push: "$teamDetails" },
          },
        },
      ]);
    }

    let eventId = req.params.event;
    let avoidMatch: any = await SpecificRestrictionModel.find({
      isDeleted: false,
      restriction: "matchup",
      event: req.params.event,
    }).lean();

    let gamesrestrictions = await SpecificRestrictionModel.find({
      isDeleted: false,
      restriction: "games",
      event: req.params.event,
    }).lean();

    let scheduledGame: any = await ScheduleGamesModel.find({
      eventid: req.params.event,
    });
    let restriction = await GeneralRestriction.findOne({
      event: req.params.event,
    }).lean();

    scheduledGame = JSON.stringify(scheduledGame);
    avoidMatch = JSON.stringify(avoidMatch);
    let arr = JSON.stringify(divisionBased);
    let eventGeneralRestriction = JSON.stringify(restriction);
    const final = await runWorker(WORKER_THREADS_HANDLER.dbBasedPairs, {
      avoidMatch: avoidMatch,
      eventId: JSON.stringify(eventId),
      gamesrestrictions: JSON.stringify(gamesrestrictions),
      teams: arr,
      games: scheduledGame,
      minNumberOfGamesPerTeam: minNumberOfGamesPerTeam,
      opponents: eventGeneralRestriction,
    });

    if (req.query.team && final.length > 0) {
      let filtered = [];
      for (let x of final) {
        if (
          x.teams[0]._id == req.query.team ||
          x.teams[1]._id == req.query.team
        ) {
          filtered.push(x);
        }
      }
      // delete first all documents of unschedule pairs on the basis of is_schedule flag false from the event of unschedule model
      // await Unschedule.deleteMany({is_scheduled:false,eventid:eventId});
      // insert multiple documents at once in unschedule pairs
      // let test = await Unschedule.insertMany(filtered);
      return sendResponse(
        res,
        true,
        200,
        "Pairs created successfully.....",
        filtered
      );
    }
    // delete first all documents of unschedule pairs on the basis of is_schedule flag false from the event of unschedule model
    // await Unschedule.deleteMany({is_scheduled:false,eventid:eventId});
    // insert multiple documents at once in unschedule pairs
    //  await Unschedule.insertMany(final);
    return sendResponse(res, true, 200, "Pairs created successfully.", final);
  } catch (error) {
    logger.error("game.controller.dbPairedMatches: internal error", {
      error,
    });
    next(error);
  }
};

/**
 * @param {*} event
 * @param {*} allowbacktoback
 * @description remove all scheduled pairs when allow back to back restriction is getting changed after scheduled matches for event  false meand = yes true means = no
 */
export const unscheduleBackToBackRestrictionChange = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const id = req.params.event;
    const getNumberOfSchedulePair = await ScheduleGamesModel.countDocuments({
      eventid: id,
    }).lean();
    if (getNumberOfSchedulePair > 0) {
      await staffRequirements.deleteMany({ eventid: id });
      await ScheduleGamesModel.deleteMany({ eventid: id });
      await RestrictionStatusModel.deleteMany({ eventid: id });
      await GameRSVP.deleteMany({ eventid: id });
      await StaffGamePay.deleteMany({ eventId: id });
      return sendResponse(res, true, 200, "Success");
    }
    return sendResponse(res, false, 200, "No pairs Found");
  } catch (error) {
    logger.error(
      "game.controller.unscheduleBackToBackRestrictionChange: internal error",
      {
        error,
      }
    );
    next(error);
  }
};

/**
 * @param {*}
 * @param {*} allowbacktoback
 * @description remove all scheduled pairs when allow back to back restriction is getting changed after scheduled matches for event  false meand = yes true means = no
 */
export const getLiveGames = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const getLiveStreamStartedGames = await ScheduleGamesModel.find({
      liveStreamStatus: true,
    })
      .lean()
      .select(["liveStreamStatus", "liveStreamChannelName"]);

    if (getLiveStreamStartedGames.length > 0) {
      await checkLiveStreamChannelStatus(getLiveStreamStartedGames);
    }

    let pipelineForOldStructure = [
      {
        $match: {
          liveStreamStatus: true,
          status: "published",
        },
      },
      ...pipelineForLiveStreamWebApp(),
    ];

    let pipelineForUpdatedStructure = [
      ...lookupForLiveStreamVideos(),
      {
        $match: {
          status: "published",
        },
      },
      ...pipelineForLiveStreamWebApp(),
    ];

    let { liveGames, total } = await getLiveGamesForAllVersions({
      pipelineForOldStructure,
      pipelineForUpdatedStructure,
    } as any) || { liveGames: [], total: 0 };

    if (total < 1) {
      return sendResponse(res, false, 200, "No live games Found");
    }
    return sendResponse(
      res,
      true,
      200,
      "Live games fetched successfully.",
      liveGames,
      total
    );
  } catch (error) {
    logger.error("game.controller.getLiveGames: internal error", {
      error,
    });
    next(error);
  }
};

/**
 * @param {*} GameId
 * @description Updade live stream status
 */
export const updateLiveStreamStatus = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.body.videoId && !req.body.scheduleId) {
      return sendResponse(res, false, 422, "Video Id or game Id is required.");
    }

    let update = {
      $set: {
        liveStreamStatus: false,
      },
    };
    // for latest app versions video id will be sent
    if (req.body.videoId) {
      if (!isValidObjectId(req.body.videoId)) {
        return sendResponse(res, false, 422, "Video Id is not valid.");
      }
      await VideoModel.findByIdAndUpdate(req.body.videoId, update);
    }

    // for old app versions game id will be sent
    if (req.body.scheduleId) {
      if (!isValidObjectId(req.body.scheduleId)) {
        return sendResponse(res, false, 422, "Game Id is not valid.");
      }
      await ScheduleGamesModel.findByIdAndUpdate(req.body.scheduleId, update);
    }

    return sendResponse(
      res,
      true,
      200,
      "Live Stream status updated successfully."
    );
  } catch (error) {
    logger.error("game.controller.updateLiveStreamStatus: internal error", {
      error,
    });
    next(error);
  }
};

/**
 * @param {*}
 * @param {*} allowbacktoback
 * @description remove all scheduled pairs when allow back to back restriction is getting changed after scheduled matches for event  false meand = yes true means = no
 */
export const getImportsLogs = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.params.eventId) {
      return sendResponse(res, false, 422, "Event params is required.");
    }
    let eventData = await EventModel.findOne({
      _id: req.params.eventId,
    }).lean();

    let getAllImportsLogs = await EventScheduleImports.aggregate([
      {
        $match: { eventId: new mongoose.Types.ObjectId(req.params.eventId) },
      },
      {
        $addFields: {
          createdAt: {
            $dateToString: {
              date: "$createdAt",
              timezone: eventData.timezone.value,
            },
          },
        },
      },
      {
        $project: {
          fileName: 1,
          resultBody: 1,
          recordCount: 1,
          successCount: 1,
          failedCount: 1,
          createdAt: 1,
        },
      },
      {
        $sort: { createdAt: -1 },
      },
    ]);
    return sendResponse(
      res,
      true,
      200,
      "success",
      getAllImportsLogs,
      getAllImportsLogs.length
    );
  } catch (error) {
    logger.error("game.controller.getImportsLogs: internal error", {
      error,
    });
    next(error);
  }
};


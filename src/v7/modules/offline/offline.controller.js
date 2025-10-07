const mongoose = require("mongoose");
const fs = require("fs");
const crypto = require("crypto");
const { S3_BUCKET } = require("../../config/s3.config");
const path = require("path");
const eventRegistrationController = require("../eventRegistration/eventRegistration.controller");
const teamController = require("../teams/team.controller");
const venueController = require("../venue/venue.controller");
const coachEventController = require("../coachEvent/coachEvent.controller");
const fan = require("../fan/fanPoint.controller");
const eventRegistrationCommonController = require("../../../common/modules/eventRegistration/eventRegistration.controller");
const divisionController = require("../division/division.controller");
const { uploadBuffer } = require("../upload/upload");
const logger = require("../../../../app-config/utills/winston.util");
const eventController = require("../event/event.controller");
const userDetailsController = require("../userDetails/userDetails.controller");
const offlineModel = require("./offline.model").default;
const TeamModel = require("../teams/team.model").default;
const EventModel = require("../event/event.model").default;
const { parentPort } = require("worker_threads");

const stringifyData = (data) => {
  return JSON.stringify(data).replace(/"/g, '"');
};

function generateSHA256Hash(input) {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}
function getNextVersion(currentVersion) {
  let [major, minor] = currentVersion.split(".");
  if (minor == undefined) {
    minor = 0;
  }
  minor = parseInt(minor);
  // Check if minor version is 9
  if (minor === 9) {
    major = parseInt(major) + 1;
    minor = 0;
  } else {
    parseInt(minor++);
  }
  let nextVersion = `${major}.${minor}`;
  return nextVersion;
}

const uploadToS3 = async (data, userId, jsonFileName, oldVersion) => {
  try {
    let nextVersion;
    if (oldVersion) {
      nextVersion = getNextVersion(oldVersion.toString());
    } else {
      nextVersion = 0.1;
    }

    // Convert JSON object to string
    const jsonString = JSON.stringify(data).replace(/"/g, '"');
    const tempPath = path.join(
      __dirname,
      `../../../../${jsonFileName}-${nextVersion}`
    );
    // Write JSON string to a file
    fs.writeFileSync(`${tempPath}`, jsonString, (err) => {
      if (err) {
        logger.error("Error writing file:", err);
        return;
      }
      logger.info("File written successfully");
    });

    const file = fs.readFileSync(tempPath);
    const Bucket = `${S3_BUCKET}/offline_${userId}`;
    const Key = `${jsonFileName}-${nextVersion}.json`;
    const uploadData = await uploadBuffer(Bucket, Key, file);

    fs.access(tempPath, fs.constants.F_OK, (err) => {
      if (err) {
        logger.error(`${tempPath} does not exist`);
      }

      fs.unlink(tempPath, (err) => {
        if (err) {
          logger.error("Error deleting file:", err);
        }
        logger.info(`${tempPath} was deleted`);
      });
    });
    return {
      profileId: userId,
      url: uploadData?.Key,
      urlVersion: nextVersion,
    };
  } catch (err) {
    logger.error("Error uploading file:", err);
  }
};

const getTeamSpecificData = async (req, res, next, teams) => {
  let teamSpecificData = {};
  let allTeams = [];
  for (let team of teams) {
    if (allTeams.includes(team.teamId.toString())) {
      break;
    }
    allTeams.push(team.teamId.toString());
  }
  allTeams = allTeams.sort();
  req.query.teamIdsForPendingRsvp = allTeams.join(",");
  req.query.withNewShiftFlow = true;
  for (let team of teams) {
    req.query.teamId = team.teamId.toString();
    const request1 = coachEventController.getHomePageDetails(req, res, next);
    const request2 = teamController.getTeam(req, res, next);
    const request3 = eventRegistrationController.getMyLeagues(
      {
        ...req,
        query: { ...req.query, type: "allLeagues", limit: 100, page: 1 },
        headers: { ...req.headers },
      },
      res,
      next
    );
    const request4 = eventRegistrationController.getMyLeagues(
      {
        ...req,
        query: { ...req.query, type: "myLeagues", limit: 100, page: 1 },
        headers: { ...req.headers },
      },
      res,
      next
    );
    const request5 = coachEventController.getAllGameEvents(
      {
        ...req,
        query: { ...req.query, type: "all" },
        headers: { ...req.headers },
      },
      res,
      next
    );

    const request6 = fan.leaderBoard(
      {
        ...req,
        query: { ...req.query },
        headers: { ...req.headers },
      },
      res,
      next
    );

    const request7 = teamController.getTeamLeaderBoard(
      {
        ...req,
        body: { teamId: req.query.teamId, eventId: [] },
        headers: { ...req.headers },
      },
      res,
      next
    );

    const request8 = eventController.getScheduledGamesTeamMonthList(
      {
        ...req,
        params: {
          ...req.params,
          teamId: req.query.teamId,
        },
        headers: { ...req.headers },
      },
      res,
      next
    );

    const request9 = teamController.getEventsForLeaderBoard(
      {
        ...req,
        query: {
          ...req.params,
          teamId: req.query.teamId,
        },
        headers: { ...req.headers },
      },
      res,
      next
    );

    const request10 = eventRegistrationController.getMyLeagues(
      {
        ...req,
        query: {
          ...req.query,
          type: "myLeagues",
          eventStatus: "past",
          limit: 100,
          page: 1,
        },
        headers: { ...req.headers },
      },
      res,
      next
    );
    // Call Promise.all with the array of prepared requests
    await Promise.all([
      request1,
      request2,
      request3,
      request4,
      request5,
      request6,
      request7,
      request8,
      request9,
      request10,
      eventRegistrationController.getAllOpportunitiesEvents(
        {
          ...req,
          query: {
            ...req.query,
            type: "opportunitiesToWork",
            filter: "available",
            limit: 10,
            page: 1,
          },
          headers: { ...req.headers },
        },
        res,
        next
      ),
      eventRegistrationController.getAllOpportunitiesEvents(
        {
          ...req,
          query: {
            ...req.query,
            type: "opportunitiesToWork",
            filter: "registered",
            limit: 10,
            page: 1,
          },
          headers: { ...req.headers },
        },
        res,
        next
      ),
      eventRegistrationController.getAllOpportunitiesEvents(
        {
          ...req,
          query: {
            ...req.query,
            type: "opportunitiesToPlay",
            filter: "available",
            limit: 10,
            page: 1,
          },
          headers: { ...req.headers },
        },
        res,
        next
      ),
      eventRegistrationController.getAllOpportunitiesEvents(
        {
          ...req,
          query: {
            ...req.query,
            type: "opportunitiesToPlay",
            filter: "registered",
            limit: 10,
            page: 1,
          },
          headers: { ...req.headers },
        },
        res,
        next
      ),
    ]).then(async (data) => {
      if (data[4].data?.length) {
        let allRequest = [];
        for (let game of data[4].data) {
          const request = coachEventController.getCoachEventById(
            {
              ...req,
              query: {
                ...req.query,
                gameType: "game",
                id: game._id,
              },
              headers: { ...req.headers },
            },
            res,
            next
          );

          allRequest.push(request);
        }
        await Promise.all(allRequest).then((res) => {
          for (let r of res) {
            teamSpecificData[
              `${
                process.env.API_URL
              }/api/v7/coach/event/getEventById?gameType=${
                r.data.eventType ? r.data.eventType : "game"
              }&id=${r.data._id}`
            ] = req.query.stringResponse
              ? JSON.stringify(r).replace(/"/g, '"')
              : r;
          }
          return true;
        });
      }
      teamSpecificData[
        `${process.env.API_URL}/api/v7/coach/event/getHomePageDetails?teamId=${team.teamId}&withNewShiftFlow=${req.query.withNewShiftFlow}`
      ] = req.query.stringResponse
        ? JSON.stringify(data[0]).replace(/"/g, '"')
        : data[0];
      teamSpecificData[
        `${process.env.API_URL}/api/v7/team/getTeamById?teamId=${team.teamId}`
      ] = req.query.stringResponse
        ? JSON.stringify(data[1]).replace(/"/g, '"')
        : data[1];
      teamSpecificData[
        `${process.env.API_URL}/api/v7/event/getMyLeagues?limit=100&page=1&teamId=${team.teamId}&type=allLeagues`
      ] = req.query.stringResponse
        ? JSON.stringify(data[2]).replace(/"/g, '"')
        : data[2];
      teamSpecificData[
        `${process.env.API_URL}/api/v7/event/getMyLeagues?limit=100&page=1&teamId=${team.teamId}&type=`
      ] = req.query.stringResponse
        ? JSON.stringify(data[3]).replace(/"/g, '"')
        : data[3];
      teamSpecificData[
        `${process.env.API_URL}/api/v7/coach/event/getAllGameEvents?limit=10&month=&page=1&teamId=${team.teamId}&type=all&year=`
      ] = req.query.stringResponse
        ? JSON.stringify(data[4]).replace(/"/g, '"')
        : data[4];

      teamSpecificData[
        `${process.env.API_URL}/api/v7/fan/leaderBoard?endDate=&limit=20&page=1&startDate=&teamId=${team.teamId}&type=`
      ] = req.query.stringResponse
        ? JSON.stringify(data[5]).replace(/"/g, '"')
        : data[5];

      teamSpecificData[
        `${process.env.API_URL}/api/v7/team/getTeamLeaderBoard?teamId=${team.teamId}`
      ] = req.query.stringResponse
        ? JSON.stringify(data[6]).replace(/"/g, '"')
        : data[6];

      teamSpecificData[
        `${process.env.API_URL}/api/v7/event/getScheduledGamesTeamMonthList/${team.teamId}`
      ] = req.query.stringResponse
        ? JSON.stringify(data[7]).replace(/"/g, '"')
        : data[7];

      teamSpecificData[
        `${process.env.API_URL}/api/v7/team/getEventsForLeaderBoard?teamId=${team.teamId}`
      ] = req.query.stringResponse
        ? JSON.stringify(data[8]).replace(/"/g, '"')
        : data[8];

      teamSpecificData[
        `${process.env.API_URL}/api/v7/event/getMyLeagues?eventStatus=past&limit=100&page=1&teamId=${team.teamId}&type=`
      ] = req.query.stringResponse
        ? JSON.stringify(data[9]).replace(/"/g, '"')
        : data[9];

      teamSpecificData[
        `${process.env.API_URL}/api/v7/event/getOpportunitiesEvents?filter=available&isFilterOn=true&limit=100&page=1&teamId=${team._id}&type=opportunitiesToWork`
      ] = req.query.stringResponse
        ? JSON.stringify(data[10]).replace(/"/g, '"')
        : data[10];

      teamSpecificData[
        `${process.env.API_URL}/api/v7/event/getOpportunitiesEvents?filter=registered&isFilterOn=true&limit=100&page=1&teamId=${team._id}&type=opportunitiesToWork`
      ] = req.query.stringResponse
        ? JSON.stringify(data[11]).replace(/"/g, '"')
        : data[11];

      teamSpecificData[
        `${process.env.API_URL}/api/v7/event/getOpportunitiesEvents?filter=available&isFilterOn=true&limit=100&page=1&teamId=${team._id}&type=opportunitiesToPlay`
      ] = req.query.stringResponse
        ? JSON.stringify(data[12])?.replace(/"/g, '"')
        : data[12];

      teamSpecificData[
        `${process.env.API_URL}/api/v7/event/getOpportunitiesEvents?filter=registered&isFilterOn=true&limit=100&page=1&teamId=${team._id}&type=opportunitiesToPlay`
      ] = req.query.stringResponse
        ? JSON.stringify(data[13])?.replace(/"/g, '"')
        : data[13];
    });
  }

  return teamSpecificData;
};

const getAllBallTeam = async () => {
  return await TeamModel.findOne({
    name: "Team All Ball",
  }).lean();
};

const bucket1Controller = async (req, res, next) => {
  try {
    const userTeams = await teamController.getMyTeams(req, res, next);
    if (!userTeams.length) {
      let allBallTeam = await getAllBallTeam();
      userTeams.push({
        teamId: allBallTeam._id,
      });
    }
    req.query.profileId = req.query.userId;
    let userSpecificData = {};
    let teamSpecificData = {};
    if (
      req.query.stringResponse == "true" ||
      req.query.stringResponse == true
    ) {
      req.query.stringResponse = true;
    } else {
      req.query.stringResponse = false;
    }
    await Promise.all([
      userDetailsController.getUserDetail(req, res, next),
      teamController.getAllTeamInvitations(req, res, next),
      teamController.getMyteamsChatDetails(req, res, next),
      teamController.getTeamByUserId(req, res, next),
      eventController.getMyRequirements(req, res, next),
      getTeamSpecificData(req, res, next, userTeams),
    ]).then((data) => {
      userSpecificData[
        `${process.env.API_URL}/api/v7/userDetails?userId=${req.query.userId}&withNewShiftFlow=true`
      ] = req.query.stringResponse
        ? JSON.stringify(data[0]).replace(/"/g, '"')
        : data[0];
      userSpecificData[
        `${process.env.API_URL}/api/v7/team/getAllTeamsInvitations?limit=100&page=1`
      ] = req.query.stringResponse
        ? JSON.stringify(data[1]).replace(/"/g, '"')
        : data[1];
      userSpecificData[
        `${process.env.API_URL}/api/v7/team/teamsChatDetails?limit=100&page=1&userId=${req.query.userId}`
      ] = req.query.stringResponse
        ? JSON.stringify(data[2]).replace(/"/g, '"')
        : data[2];
      userSpecificData[
        `${process.env.API_URL}/api/v7/team/getMyTeams?limit=100&page=1&userId=${req.query.userId}`
      ] = req.query.stringResponse
        ? JSON.stringify(data[3]).replace(/"/g, '"')
        : data[3];
      userSpecificData[
        `${process.env.API_URL}/api/v7/event/getMyRequirements?profileId=${req.query.userId}`
      ] = req.query.stringResponse
        ? JSON.stringify(data[4]).replace(/"/g, '"')
        : data[4];
      teamSpecificData = data[5];
    });

    let teams = [];
    for (let team of userTeams) {
      if (!teams.includes(team.teamId.toString())) {
        teams.push(team.teamId.toString());
      }
    }
    teams = teams.sort();
    req.query.teamId = teams.join(",");

    let myTeamsData = await teamController.getTeams(req, res, next);

    userSpecificData[
      `${process.env.API_URL}/api/v7/team/getTeams?teamId=${req.query.teamId}`
    ] = req.query.stringResponse
      ? JSON.stringify(myTeamsData).replace(/"/g, '"')
      : myTeamsData;

    if (req.query.callFrom == "cron") {
      return await uploadToS3(
        {
          data: {
            ...userSpecificData,
            ...teamSpecificData,
          },
        },
        req.query.userId,
        "bucket1",
        req.query.oldVersion
      );
    } else {
      res.send({
        status: true,
        statusCode: 200,
        statusMessage: "Offline details fetched successfully.",
        data: {
          ...userSpecificData,
          ...teamSpecificData,
        },
      });
    }
  } catch (err) {
    logger.error("Error bucket 1:", err);
  }
};

const bucket2EventsController = async (req, res, next) => {
  try {
    let allRegisteredEvents = [];
    if (
      req.query.stringResponse == "true" ||
      req.query.stringResponse == true
    ) {
      req.query.stringResponse = true;
    } else {
      req.query.stringResponse = false;
    }

    if (req.query.eventId?.includes("%2C")) {
      req.query.eventId = req.query.eventId?.split("%2C");
    } else {
      req.query.eventId = req.query.eventId?.split(",");
    }

    if (req.query.eventId) {
      allRegisteredEvents = req.query.eventId;
    } else {
      allRegisteredEvents = await eventRegistrationController.allLeagueIds(req);
    }
    for (let event of allRegisteredEvents) {
      const leagueWiseSchedule = {};
      const request = eventRegistrationCommonController.getMyLeagueSchedule(
        {
          ...req,
          query: {
            ...req.query,
            eventId: event,
            page: 1,
            limit: 10,
          },
          headers: { ...req.headers },
        },
        res,
        next
      );

      const request1 = eventRegistrationCommonController.getMyLeaguesAllVenues(
        {
          ...req,
          query: {
            ...req.query,
            eventId: event,
          },
          headers: { ...req.headers },
        },
        res,
        next
      );

      const request2 =
        eventRegistrationCommonController.getMyLeagueAllDivisions(
          {
            ...req,
            query: {
              ...req.query,
              eventId: event,
              // limit: 10,
              // page: 1,
            },
            headers: { ...req.headers },
          },
          res,
          next
        );

      const request3 =
        eventRegistrationCommonController.getMyLeagueAllTeamsByDivisions(
          {
            ...req,
            query: {
              ...req.query,
              eventId: event,
            },
            headers: { ...req.headers },
          },
          res,
          next
        );

      const request4 = divisionController.getDivisions(
        {
          ...req,
          query: {
            ...req.query,
            eventId: event,
          },
          headers: { ...req.headers },
        },
        res,
        next
      );

      const request5 = eventRegistrationController.getEventRegisterById(
        {
          ...req,
          query: {
            ...req.query,
            eventId: event,
          },
          headers: { ...req.headers },
        },
        res,
        next
      );

      await Promise.all([
        request,
        request1,
        request2,
        request3,
        request4,
        request5,
      ]).then(async (data) => {
        let allGameIds = [];
        let allGameRequests = [];
        const leagueData = data[0]?.data || [];

        leagueData.forEach((league) => {
          const matches = league.matches || [];
          matches.forEach((match) => {
            const pairs = match.pairs || [];
            pairs.forEach((pair) => {
              const scheduleId = pair.scheduleId?.toString();
              if (scheduleId) {
                allGameIds.push(scheduleId);
              }
            });
          });
        });

        if (
          (allGameIds.length && req.query.showGame == "true") ||
          req.query.showGame == true
        ) {
          for (let game of allGameIds) {
            let request = coachEventController.getCoachEventById(
              {
                ...req,
                query: {
                  ...req.query,
                  gameType: "game",
                  id: game,
                },
                headers: { ...req.headers },
              },
              res,
              next
            );

            allGameRequests.push(request);
          }
        }

        if (req.query.showGame == "true" || req.query.showGame == true) {
          await Promise.all(allGameRequests).then((data) => {
            for (let d of data) {
              leagueWiseSchedule[
                `${process.env.API_URL}/api/v7/coach/event/getEventById?gameType=game&id=${d.data._id}`
              ] = req.query.stringResponse
                ? JSON.stringify(d).replace(/"/g, '"')
                : d;
            }
            return true;
          });
        }

        let allVenueRequest = [];
        if (data[1].data.event.venuesId.length) {
          for (let venue of data[1].data.event.venuesId) {
            const request1 = venueController.getVenueById(
              {
                ...req,
                query: {
                  ...req.query,
                  eventId: event,
                  id: venue._id.toString(),
                },
                params: {
                  ...req.params,
                  id: venue._id.toString(),
                },
                headers: { ...req.headers },
              },
              res,
              next
            );

            const request2 = venueController.getCourtsByvenueId(
              {
                ...req,
                query: {
                  ...req.query,
                  venueId: venue._id.toString(),
                },
                headers: { ...req.headers },
              },
              res,
              next
            );

            const request3 = eventRegistrationController.getSchedulesByVenueId(
              {
                ...req,
                query: {
                  ...req.query,
                  venueId: venue._id.toString(),
                  eventId: event,
                },
                headers: { ...req.headers },
              },
              res,
              next
            );

            allVenueRequest.push(request1, request2, request3);
          }

          await Promise.all(allVenueRequest).then((res) => {
            for (let r of res) {
              if (r.from == "getVenueById") {
                leagueWiseSchedule[
                  `${process.env.API_URL}/api/v7/event/getMyLeague/venueById?eventId=${event}&id=${r.data._id}`
                ] = req.query.stringResponse
                  ? JSON.stringify(r).replace(/"/g, '"')
                  : r;
              } else if (r.from == "getSchedulesByVenueId") {
                leagueWiseSchedule[
                  `${process.env.API_URL}/api/v7/event/schedule/byVenueId?eventId=${event}&venueId=${r.venueId}`
                ] = req.query.stringResponse
                  ? JSON.stringify(r).replace(/"/g, '"')
                  : r;
              } else {
                leagueWiseSchedule[
                  `${process.env.API_URL}/api/v7/venue/getCourtsByvenueId?venueId=${r.venueId}`
                ] = req.query.stringResponse
                  ? JSON.stringify(r).replace(/"/g, '"')
                  : r;
              }
            }

            return true;
          });
        }

        let allStandingRequests = [];
        if (data[2].data.length) {
          for (let div of data[2].data) {
            const request1 =
              eventRegistrationCommonController.getMyLeagueAllTeamsStandingByDivisionId(
                {
                  ...req,
                  query: {
                    ...req.query,
                    eventId: event,
                    divisionId: div._id.toString(),
                    type: "all",
                    leagueType: "record",
                    // limit: 10,
                    // page: 1,
                  },
                  headers: { ...req.headers },
                },
                res,
                next
              );

            const request2 =
              eventRegistrationCommonController.getMyLeagueAllTeamsStandingByDivisionId(
                {
                  ...req,
                  query: {
                    ...req.query,
                    eventId: event,
                    divisionId: div._id.toString(),
                    type: "all",
                    leagueType: "winPer",
                    // limit: 10,
                    // page: 1,
                  },
                  headers: { ...req.headers },
                },
                res,
                next
              );

            const request3 =
              eventRegistrationCommonController.getMyLeagueSchedule(
                {
                  ...req,
                  query: {
                    ...req.query,
                    eventId: event,
                    divisionid: div._id.toString(),
                  },
                  headers: { ...req.headers },
                },
                res,
                next
              );

            const request4 =
              eventRegistrationCommonController.getMyLeagueTeamsLeaderBoard(
                {
                  ...req,
                  query: {
                    ...req.query,
                    eventId: event,
                    divisionId: div._id.toString(),
                  },
                  headers: { ...req.headers },
                },
                res,
                next
              );
            allStandingRequests.push(request1, request2, request3, request4);
          }

          await Promise.all(allStandingRequests).then((data) => {
            for (let d of data) {
              if (d.from == "getMyLeagueSchedule") {
                leagueWiseSchedule[
                  `${process.env.API_URL}/api/v7/event/getMyLeagueSchedule?divisionid=${d.divisionid}&eventId=${event}&gender=`
                ] = req.query.stringResponse
                  ? JSON.stringify(d).replace(/"/g, '"')
                  : d;
              } else if (d.from == "getMyLeagueTeamsLeaderBoard") {
                leagueWiseSchedule[
                  `${process.env.API_URL}/api/v7/event/getMyLeague/teamsLeaderBoard?divisionId=${d.divisionid}&teamId=&eventId=${event}`
                ] = req.query.stringResponse
                  ? JSON.stringify(d).replace(/"/g, '"')
                  : d;
              } else {
                leagueWiseSchedule[
                  `${process.env.API_URL}/api/v7/event/getMyLeague/allTeamsStanding/byDivisionId?divisionId=${d.divisionId}&eventId=${event}&leagueType=${d.leagueType}&limit=100&page=1&type=all`
                ] = req.query.stringResponse
                  ? JSON.stringify(d).replace(/"/g, '"')
                  : d;
              }
            }
            return true;
          });
        }

        let allTeams = [];
        let allRequest = [];
        const divisionData = data[3]?.data || [];

        divisionData.forEach((div) => {
          const registeredTeams = div.registeredTeams || [];
          registeredTeams.forEach((team) => {
            const teamId = team._id?.toString();
            if (teamId && !allTeams.includes(teamId)) {
              allTeams.push(teamId);
            }
          });
        });

        if (allTeams.length) {
          for (let team of allTeams) {
            const request = coachEventController.getAllGameEvents(
              {
                ...req,
                query: {
                  ...req.query,
                  type: "all",
                  eventId: event,
                  teamId: team,
                  limit: 10,
                  page: 1,
                },
                headers: { ...req.headers },
              },
              res,
              next
            );

            const request1 = eventController.getScheduledGamesTeamMonthList(
              {
                ...req,
                params: {
                  ...req.params,
                  eventId: event,
                  teamId: team,
                },
                headers: { ...req.headers },
              },
              res,
              next
            );
            allRequest.push(request, request1);
          }

          await Promise.all(allRequest).then((res) => {
            for (let r of res) {
              if (r.from == "getScheduledGamesTeamMonthList") {
                leagueWiseSchedule[
                  `${process.env.API_URL}/api/v7/event/getScheduledGamesTeamMonthList/${r.teamId}/${event}`
                ] = req.query.stringResponse
                  ? JSON.stringify(r).replace(/"/g, '"')
                  : r;
              } else {
                leagueWiseSchedule[
                  `${process.env.API_URL}/api/v7/coach/event/getAllGameEvents?eventId=${event}&limit=10&month=&page=1&teamId=${r.teamId}&type=all&year=`
                ] = req.query.stringResponse
                  ? JSON.stringify(r).replace(/"/g, '"')
                  : r;
              }
            }
            return true;
          });
        }

        leagueWiseSchedule[
          `${process.env.API_URL}/api/v7/event/getMyLeagueSchedule?divisionid=&eventId=${event}&gender=`
        ] = req.query.stringResponse
          ? JSON.stringify(data[0]).replace(/"/g, '"')
          : data[0];
        leagueWiseSchedule[
          `${process.env.API_URL}/api/v7/event/getMyLeague/venues?eventId=${event}`
        ] = req.query.stringResponse
          ? JSON.stringify(data[1]).replace(/"/g, '"')
          : data[1];
        leagueWiseSchedule[
          `${process.env.API_URL}/api/v7/event/getMyLeague/divisions?eventId=${event}`
        ] = req.query.stringResponse
          ? JSON.stringify(data[2]).replace(/"/g, '"')
          : data[2];
        leagueWiseSchedule[
          `${process.env.API_URL}/api/v7/event/getMyLeague/allTeams/byDivisions?eventId=${event}`
        ] = req.query.stringResponse
          ? JSON.stringify(data[3]).replace(/"/g, '"')
          : data[3];
        leagueWiseSchedule[
          `${process.env.API_URL}/api/v7/division/getAllDivisions?eventId=${event}`
        ] = req.query.stringResponse
          ? JSON.stringify(data[4]).replace(/"/g, '"')
          : data[4];
        leagueWiseSchedule[
          `${process.env.API_URL}/api/v7/event/getEventRegisterById?eventId=${event}`
        ] = req.query.stringResponse
          ? JSON.stringify(data[5]).replace(/"/g, '"')
          : data[5];
      });
      const eventData = await EventModel.findOne({ _id: event }).select(
        "eventOfflineUrl"
      );
      const eventOfflineUrl = await uploadToS3(
        {
          data: leagueWiseSchedule,
        },
        `eventId_${event}`,
        "bucket2",
        eventData?.eventOfflineUrl
          ? eventData?.eventOfflineUrl.split("-")[1].replace(".json", "")
          : 0
      );
      if (eventOfflineUrl) {
        await EventModel.updateOne(
          { _id: event },
          { $set: { eventOfflineUrl: eventOfflineUrl.url } }
        );
        parentPort.postMessage({
          eventId: event,
          eventOfflineUrl: eventOfflineUrl.url,
          callFrom: "bucketEvent2Controller",
        });
      }
    }
  } catch (err) {
    logger.error("Error bucket 2:", err);
  }
};

const bucket3Controller = async (req, res, next) => {
  try {
    const userTeams = await teamController.getMyTeams(req, res, next);
    if (!userTeams.length) {
      let allBallTeam = await getAllBallTeam();
      userTeams.push({
        teamId: allBallTeam._id,
      });
    }
    let teams = [];
    let allRequest = [];
    if (
      req.query.stringResponse == "true" ||
      req.query.stringResponse == true
    ) {
      req.query.stringResponse = true;
    } else {
      req.query.stringResponse = false;
    }
    let allGetTeamRequest = [];
    for (let team of userTeams) {
      req.query.teamId = team.teamId.toString();
      if (!teams.includes(req.query.teamId)) {
        teams.push(req.query.teamId);
        const request1 = teamController.getTeam(
          {
            ...req,
            query: {
              ...req.query,
              teamId: team.teamId.toString(),
            },
          },
          res,
          next
        );
        allGetTeamRequest.push(request1);
      }
    }

    let allUserIds = [];
    await Promise.all(allGetTeamRequest).then((data) => {
      for (let team of data) {
        if (team.data?.allMembers?.length) {
          for (let member of team.data.allMembers) {
            if (
              member.userId &&
              member.userId != "" &&
              member.userId != null &&
              !allUserIds.includes(member.userId.toString())
            ) {
              allUserIds.push(member.userId.toString());
            } else {
              if (!allUserIds.includes(member.invitationId.toString())) {
                allUserIds.push(member.invitationId);
              }
            }
          }
        }
      }
      return true;
    });

    let allUserRequest = [];
    if (allUserIds.length) {
      for (let userId of allUserIds) {
        const request1 = userDetailsController.getUserDetail(
          {
            ...req,
            query: {
              ...req.query,
              userId: userId,
            },
          },
          res,
          next
        );

        allUserRequest.push(request1);
      }
    }

    let userSpecificData = {};
    await Promise.all(allUserRequest).then((data) => {
      for (let user of data) {
        userSpecificData[
          `${process.env.API_URL}/api/v7/userDetails?userId=${user.data._id}`
        ] = req.query.stringResponse
          ? JSON.stringify(user).replace(/"/g, '"')
          : user;
      }
    });
    teams = teams.sort();
    req.query.teamId = teams.join(",");
    const request1 = coachEventController.getAllCoachEvents(
      {
        ...req,
        query: {
          ...req.query,
          type: "upcoming",
          gameType: "all",
          limit: 10,
          page: 1,
        },
        headers: { ...req.headers },
      },
      res,
      next
    );
    const request2 = coachEventController.getAllCoachEvents(
      {
        ...req,
        query: {
          ...req.query,
          type: "past",
          gameType: "all",
          limit: 10,
          page: 1,
        },
        headers: { ...req.headers },
      },
      res,
      next
    );
    const request3 = coachEventController.getScheduleList(
      {
        ...req,
        query: {
          ...req.query,
          type: "upcoming",
          gameType: "all",
          limit: 10,
          page: 1,
          userId: req.user.id,
        },
        headers: { ...req.headers },
        body: { teamIds: teams },
      },
      res,
      next
    );
    const request4 = coachEventController.getScheduleList(
      {
        ...req,
        query: {
          ...req.query,
          type: "past",
          gameType: "all",
          limit: 10,
          page: 1,
          userId: req.user.id,
        },
        headers: { ...req.headers },
        body: { teamIds: teams },
      },
      res,
      next
    );
    allRequest.push(request1, request2, request3, request4);

    let eventData = {};
    const teamHash = generateSHA256Hash(req.query.teamId);
    let scheduleList = await Promise.all(allRequest).then((data) => {
      eventData[
        `${process.env.API_URL}/api/v7/coach/event/getAllEvents?gameType=all&limit=10&page=1&role=player&teamId=${req.query.teamId}&type=${data[0].type}`
      ] = req.query.stringResponse ? stringifyData(data[0]) : data[0];
      eventData[
        `${process.env.API_URL}/api/v7/coach/event/getAllEvents?gameType=all&limit=10&page=1&role=player&teamId=${req.query.teamId}&type=${data[1].type}`
      ] = req.query.stringResponse ? stringifyData(data[1]) : data[1];
      eventData[
        `${process.env.API_URL}/api/v7/coach/event/getAllEvents?gameType=all&limit=10&page=1&role=player&type=${data[2].type}&userId=${req.user.id}`
      ] = req.query.stringResponse ? stringifyData(data[2]) : data[2];
      eventData[
        `${process.env.API_URL}/api/v7/coach/event/getAllEvents?gameType=all&limit=10&page=1&role=player&type=${data[3].type}&userId=${req.user.id}`
      ] = req.query.stringResponse ? stringifyData(data[3]) : data[3];
      eventData[
        `${process.env.API_URL}/api/v7/coach/event/getAllEvents?gameType=all&hashedTeamIds=${teamHash}&limit=10&page=1&role=player&type=${data[2].type}&userId=${req.user.id}`
      ] = req.query.stringResponse ? stringifyData(data[2]) : data[2];
      eventData[
        `${process.env.API_URL}/api/v7/coach/event/getAllEvents?gameType=all&hashedTeamIds=${teamHash}&limit=10&page=1&role=player&type=${data[3].type}&userId=${req.user.id}`
      ] = req.query.stringResponse ? stringifyData(data[3]) : data[3];
      return data;
    });

    const totalEvents = scheduleList[0].data.events.concat(
      scheduleList[1].data.events,
      scheduleList[2].data.events,
      scheduleList[3].data.events
    );
    const gameDetailRequestMade = new Set();

    let gameDetails = {};
    if (totalEvents.length) {
      let allRequest = [];
      for (let event of totalEvents) {
        if (gameDetailRequestMade.has(event._id.toString())) {
          continue;
        }
        gameDetailRequestMade.add(event._id.toString());
        const request = coachEventController.getCoachEventById(
          {
            ...req,
            query: {
              ...req.query,
              gameType: event.eventType,
              id: event._id,
            },
            headers: { ...req.headers },
          },
          res,
          next
        );
        allRequest.push(request);
      }

      await Promise.all(allRequest).then((res) => {
        for (let r of res) {
          gameDetails[
            `${process.env.API_URL}/api/v7/coach/event/getEventById?gameType=${
              r.data.eventType ? r.data.eventType : "game"
            }&id=${r.data._id}`
          ] = req.query.stringResponse
            ? JSON.stringify(r).replace(/"/g, '"')
            : r;
        }
        return true;
      });
    }

    return await uploadToS3(
      {
        data: {
          ...eventData,
          ...gameDetails,
          ...userSpecificData,
        },
      },
      req.query.userId,
      "bucket3",
      req.query.oldVersion
    );
  } catch (err) {
    logger.error("Error bucket 3:", err);
  }
};

const getOfflineData = async (req, res, next) => {
  try {
    let userId = req.query.userId ? req.query.userId : req.user.id;
    let lastCreatedOfflineData = await offlineModel
      .find({
        profileId: userId,
      })
      .sort({ createdAt: -1 });
    const userTeams = await teamController.getMyTeams(req, res, next);
    if (!userTeams.length) {
      let allBallTeam = await getAllBallTeam();
      userTeams.push({
        teamId: allBallTeam._id,
      });
    }
    req.body.teamIds = userTeams.map((team) =>
      mongoose.Types.ObjectId(team.teamId)
    );
    const allRegisteredEvents = await eventRegistrationController.allLeagueIds(
      req
    );
    const bucket2EventOfflineUrls = await EventModel.find({
      _id: { $in: allRegisteredEvents },
    })
      .select("eventOfflineUrl")
      .lean();
    const data = lastCreatedOfflineData.length
      ? JSON.parse(JSON.stringify(lastCreatedOfflineData[0]))
      : {};
    data["bucket2EventOfflineUrls"] = bucket2EventOfflineUrls.map(
      (x) => x.eventOfflineUrl
    );
    res.send({
      status: true,
      statusCode: 200,
      statusMessage: "Offline details fetched successfully.",
      data,
    });
  } catch (err) {
    logger.error("Error getOfflineData:", err);
  }
};
module.exports = {
  bucket1Controller,
  bucket2EventsController,
  bucket3Controller,
  getOfflineData,
};

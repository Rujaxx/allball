const { default: mongoose, isValidObjectId } = require("mongoose");
const ScheduleGamesModel =
  require("../schedulegames/schedulegames.model").default;
const VideoModel = require("../scoreboard/video.model");
const TeamModel = require("../teams/team.model").default;
const {
  splitDataFromChannelName,
  pipelineForLiveStream,
} = require("../../helpers/livestream.helper");
const {
  removeUndefinedOrBlankValues,
} = require("../../../common/helpers/removeUndefinedValues.helper");
const {
  capitalizeFirstLetter,
} = require("../../../common/helpers/string-utils");
const {
  AgoraException,
  AgoraRecordingInProgressException,
  agoraAcquireRecording,
  agoraGenerateToken,
  agoraIsWebhookSignatureValid,
  agoraMakeRecordingUrlForChannel,
  agoraMakeRecordingUrlForFilename,
  agoraQueryRecording,
  agoraStartRecording,
  agoraStopRecording,
} = require("../../../common/modules/agora/agora");
const {
  ffprobeForVideoDetails,
} = require("../../../common/modules/livestream/recordingsProcessing");
const { uploadVideoUrl } = require("../../helpers/scoreboard.helper");
const { sendResponse } = require("../../helpers/requestHandler.helper");
const { GameFilmList } = require("../clipBuilder/clipBuilder.controller");
const { convertSecondsToHMS } = require("../../../common/helpers/time-format");
const FcmNotification = require("../../helpers/fcmNotification");
const {
  getTeamRolesToSendPN,
} = require("../../../common/modules/teams/team-helpers");
const logger = require("../../../../app-config/utills/winston.util");

exports.generateToken = async (req, res, next) => {
  try {
    const token = agoraGenerateToken(req.body);
    return sendResponse(
      res,
      true,
      200,
      "SDK token generated successfully.",
      token
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

exports.startRecording = async (req, res, next) => {
  try {
    const {
      appId,
      sdkToken,
      channelName,
      deviceId,
      uid,
      liveStreamRecordedTeamId,
      videoId: origVideoId,
    } = req.body;

    const userId = req.user.id;

    if (origVideoId && isValidObjectId(origVideoId)) {
      // The caller has passed an existing videoId.  This means that they
      // have a recording recently in progress and want us to check whether
      // it is still valid.  If it is, we will return the same videoId.
      const { isOngoing, video } = await isRecordingStillOngoing({
        appId,
        videoId: origVideoId,
      });
      if (isOngoing) {
        const resp = {
          resourceId: video.liveStreamRecordingResourceId,
          sid: video.liveStreamRecordingSid,
          videoId: origVideoId,
        };
        return sendResponse(res, true, 200, "OK", resp);
      }
    }

    const acquireData = {
      cname: channelName,
      uid,
      clientRequest: {
        region: "NA", //us-east-2
        resourceExpiredHour: 24,
      },
    };
    const resourceId = await agoraAcquireRecording({
      appId,
      params: acquireData,
    });

    //Start API request
    const startRecordingData = {
      cname: channelName,
      uid,
      clientRequest: {
        token: sdkToken,
        storageConfig: {
          secretKey: process.env.S3_SECRET_ACCESS_KEY,
          vendor: 1,
          region: 1,
          fileNamePrefix: ["livestream"],
          bucket: process.env.S3_BUCKET,
          accessKey: process.env.S3_ACCESS_KEY,
        },
        recordingConfig: {
          channelType: 1,
          audioCodec: 1,
          videoProfile: 480,
          videoCodec: 1,
          maxIdleTime: 7200,
          transcodingConfig: {
            width: 1920,
            height: 1080,
            fps: 30,
            bitrate: 4500,
          },
        },
        recordingFileConfig: {
          avFileType: ["hls", "mp4"],
        },
      },
    };

    let sid;
    try {
      sid = await agoraStartRecording({
        appId,
        resourceId,
        params: startRecordingData,
      });
    } catch (err) {
      if (err instanceof AgoraRecordingInProgressException) {
        // Agora told us that this user / channel is already being recorded,
        // but it didn't give us the sid for that.  Recover by finding it in
        // our database.
        const video = await VideoModel.findOne({
          liveStreamChannelName: channelName,
          liveStreamRecordingResourceId: resourceId,
          liveStreamStatus: true,
        });
        const prevSid = video?.liveStreamRecordingSid;
        if (prevSid) {
          sid = prevSid;
          logger.info(
            "livestream.startRecording: recovered sid from database",
            { channelName, resourceId, sid }
          );
        } else {
          throw new AgoraException(
            "Recording in progress but we don't have a record of it"
          );
        }
      } else {
        throw err;
      }
    }

    //splitDataFromChannelName will be used for getting schedule id for both old and new version[In old versions channel name was channel concatenated with schedule id. In new versions channelName will be scheduleId_deviceId]
    let { scheduleId } = splitDataFromChannelName(channelName);
    if (!mongoose.Types.ObjectId.isValid(scheduleId)) {
      throw new Error("Schedule id is invalid.");
    }
    const findScheduleGame = await ScheduleGamesModel.findById(
      scheduleId
    ).lean();
    if (!findScheduleGame) {
      throw new Error("Game not found.");
    }
    /**
     * The below query needs to be removed once all the dependent APIs should be updated
     * Because we have shifted all the values from scheduleGames table to videos table
     * to support multiple live stream. From Line 119 to 129
     * To support old records we need to execute a script which will transfer the data from
     * ScheduleGames table to Videos table
     */
    await ScheduleGamesModel.findByIdAndUpdate(scheduleId, {
      $set: removeUndefinedOrBlankValues({
        liveStreamChannelName: channelName,
        liveStreamStatus: true,
        liveStreamStartDate: new Date(),
        liveStreamRecordedTeamId,
      }),
      $addToSet: {
        liveStreamRecordedBy: userId,
      },
    });

    const videoUrl = agoraMakeRecordingUrlForChannel({ sid, channelName });
    const videoData = removeUndefinedOrBlankValues({
      calendarEventId: scheduleId,
      recordedById: userId,
      type: "live",
      deviceId,
      liveStreamChannelName: channelName,
      liveStreamRecordingResourceId: resourceId,
      liveStreamRecordingSid: sid,
      liveStreamStatus: true,
      videoUrl,
      teamId: liveStreamRecordedTeamId,
      teamIds: findScheduleGame.teams?.map((x) => x?.teamid).filter(Boolean),
      videoLogs: req.body.videoLogs || {},
    });
    const video = await VideoModel.create(videoData);
    const videoId = video._id;

    await updateGameWithLiveStreamDetails({
      scheduleGameId: scheduleId,
      videoId,
      videoUrl,
    });

    const resp = {
      sid,
      videoId,
      resourceId,
    };

    logger.info(
      `livestream.startRecording: user ${userId} created live stream ${videoId} with sid ${sid}`
    );

    let teamOneName = "";
    let teamTwoName = "";

    const allTeamMembers = await getTeamRolesToSendPN(
      {
        isDeleted: false,
        profileId: { $ne: new mongoose.Types.ObjectId(req.user.id) },
        teamId: {
          $in: findScheduleGame.teams.map((team) =>
            mongoose.Types.ObjectId(team.teamid)
          ),
        },
      },
      {
        $filter: {
          input: "$notificationPreferences",
          as: "setting",
          cond: {
            $eq: ["$$setting.pnType", "liveStream"],
          },
        },
      }
    );

    const teams = await TeamModel.find({
      _id: {
        $in: [
          findScheduleGame.teams[0].teamid,
          findScheduleGame.teams[1].teamid,
        ],
      },
    }).select(["name"]);

    let notificationSendedTokens = [];
    for (let member of allTeamMembers) {
      if (
        (!notificationSendedTokens.includes(member.fcmToken) &&
          member.preferenceSetting.length < 1) ||
        (!notificationSendedTokens.includes(member.fcmToken) &&
          member.preferenceSetting.length > 0 &&
          member.preferenceSetting[0].isActive)
      ) {
        if (member.teamId.toString() == teams[0]._id.toString()) {
          teamOneName = teams[0].name;
          teamTwoName = teams[1].name;
        } else {
          teamOneName = teams[1].name;
          teamTwoName = teams[0].name;
        }
        FcmNotification(
          `🎥 Livestream Alert! ${capitalizeFirstLetter(
            teamOneName
          )} versus ${capitalizeFirstLetter(
            teamTwoName
          )} is live streaming now!`,
          [member.fcmToken],
          {
            url: `allball://liveStream/${member.teamId.toString()}/${member.profileId.toString()}`,
            teamId: member.teamId.toString(),
            pnType: "liveStream",
            profileId: member.profileId.toString(),
            eventId: scheduleId.toString(),
            eventType: "game",
          }
        );
        notificationSendedTokens.push(member.fcmToken);
      }
    }
    return sendResponse(
      res,
      true,
      200,
      "Live Streaming recording started successfully.",
      resp,
      0
    );
  } catch (error) {
    if (error instanceof AgoraException) {
      return sendResponse(res, false, 503, `Agora error: ${error.message}`);
    } else {
      logger.error("livestream.startRecording: internal error", { error });
      next(error);
    }
  }
};

/**
 * @param {string} appId
 * @param {string|ObjectId} videoId
 * @return {Promise<{isOngoing: boolean, video: VideoModel|undefined}>}
 */
async function isRecordingStillOngoing({ appId, videoId }) {
  const video = await VideoModel.findById(videoId).lean();
  const {
    liveStreamRecordingResourceId,
    liveStreamRecordingSid,
    liveStreamStatus,
  } = video || {};
  if (
    !liveStreamStatus ||
    !liveStreamRecordingResourceId ||
    !liveStreamRecordingSid
  ) {
    return { isOngoing: false, video: undefined };
  }
  const resp = await agoraQueryRecording({
    appId,
    resourceId: liveStreamRecordingResourceId,
    sid: liveStreamRecordingSid,
  });
  const status = resp?.serverResponse?.status;
  // See https://docs.agora.io/en/cloud-recording/reference/rest-api/query
  // 6 is "received request to stop" so statuses lower than that mean this
  // recording is starting up or in progress.
  return {
    isOngoing: status && typeof status === "number" && status < 6,
    video,
  };
}

exports.stopRecording = (req, res, next) => {
  return stopRecordingHelper(req, res, next, true, false);
};

exports.stopRecordingv7 = (req, res, next) => {
  return stopRecordingHelper(req, res, next, true, true);
};

//stop testing
exports.stopRecordingTesting = async (req, res, next) => {
  const data = stopRecordingHelper(req, res, next, false, true);
  /**
   * While testing this we were getting an exception from ffprobe library (Not accessible) that is why
   * Calling the agora callback after some time so that the videoURL can be loaded and ffprobe
   * function exception can be avoided.
   */
  setTimeout(() => {
    this.agoraCallback(
      {
        body: {
          sid: req.body.sidId,
          payload: {
            cname: req.body.channelName,
          },
          isNonProductionEnv: true,
        },
      },
      res
    );
  }, 5000);

  return data;
};

/**
 * Call Agora to stop the live stream recording, and record that in the
 * Video model.
 *
 * @param req
 * @param res
 * @param next
 * @param {boolean} isAsync If true, use { async: true } in the clientRequest
 * field in the call to Agora. If this is set, the stop request returns
 * immediately and does not wait for the recording to be copied to S3. We
 * will get a callback from Agora when the video is ready (see `agoraCallback`).
 * If false, this does not happen and so the video is ready as soon as the
 * call to Agora returns. We run ffprobe at this point.  For production, we
 * use isAsync=true, because for large videos the copy to S3 can take a long
 * time and the request can time out otherwise.  For our test systems, we
 * use isAsync=false because those systems cannot receive callbacks from Agora
 * (the callback URL is set to production). This is a downside of our current
 * architecture (we would need to be able to forward callbacks from prod to
 * QA and we currently can't).
 * @param {boolean} addGameFilmListToResponse True to add the current game
 * film list as part of the response. This changes the shape of the response
 * so we have a different endpoint for it so older clients still see the
 * old format.
 * @return {Promise<*>}
 */
async function stopRecordingHelper(
  req,
  res,
  next,
  isAsync,
  addGameFilmListToResponse
) {
  try {
    const { appId, resourceId, sidId, channelName, gameId, videoId, uid } =
      req.body;
    const userId = req.user.id;

    const stopRecordingData = {
      uid,
      cname: channelName,
      clientRequest: isAsync ? { async: true } : {},
    };
    //splitDataFromChannelName will be used for getting device id in new version[channelName is scheduleId_deviceId]
    const { deviceId } = splitDataFromChannelName(channelName);
    const stopRecordingResult = await agoraStopRecording({
      appId,
      resourceId,
      sidId,
      params: stopRecordingData,
    });

    let videoUrl;
    let status;
    let videoParams;
    if (isAsync) {
      videoUrl = agoraMakeRecordingUrlForChannel({ sid: sidId, channelName });
      status = "pending";
      videoParams = {};
    } else {
      const videofileName =
        stopRecordingResult.serverResponse.fileList[0].fileName;
      videoUrl = agoraMakeRecordingUrlForFilename(videofileName);
      status = "uploaded";

      const { videoLengthInSeconds, videoResolution } =
        await ffprobeForVideoDetails(videoUrl);
      const videoLength = convertSecondsToHMS(videoLengthInSeconds);
      videoParams = {
        videoLength,
        videoLengthInSeconds,
        videoResolution,
        teamId: req.body.teamId,
      };
    }

    const existingVideo = videoId
      ? await VideoModel.findById(videoId)
      : await VideoModel.findOne({
          calendarEventId: gameId,
          status,
        });
    let saveUploadingVideo;
    if (!existingVideo) {
      saveUploadingVideo = await VideoModel.create({
        calendarEventId: gameId,
        recordedById: userId,
        type: "live",
        liveStreamStatus: false,
        status,
        videoUrl,
        videoLogs: req.body.videoLogs || {},
        ...videoParams,
      });
    } else {
      existingVideo.liveStreamStatus = false;
      existingVideo.status = status;
      existingVideo.videoUrl = videoUrl;
      existingVideo.videoLogs = req.body?.videoLogs || {};
      for (const [key, value] of Object.entries(videoParams)) {
        existingVideo[key] = value;
      }
      saveUploadingVideo = await existingVideo.save();
    }

    const videoData = {
      calendarEventId: gameId,
      recordedById: userId,
      videoUrl,
      type: "live",
      videoId: saveUploadingVideo?._id,
      deviceId,
      videoLogs: req.body.videoLogs || {},
    };
    const savedVideo = await uploadVideoUrl(videoData);
    stopRecordingResult.videoId = saveUploadingVideo?._id;

    // fan point awards - recording a game
    const fanPointsAwardData = savedVideo?.fanPointAward;

    await ScheduleGamesModel.updateOne(
      {
        _id: req.body.gameId,
      },
      {
        $set: {
          liveStreamStatus: false,
        },
      }
    );

    if (addGameFilmListToResponse) {
      const gameData = { gameId: req.body.gameId, limit: 100, page: 1 };
      let getGameFilmListData = await GameFilmList(gameData);
      let result = {
        stopResponse: stopRecordingResult,
        gameFilmList: getGameFilmListData,
      };
      return sendResponse(
        res,
        true,
        200,
        "Live Streaming recording stopped successfully.",
        result,
        0,
        fanPointsAwardData
      );
    } else {
      return sendResponse(
        res,
        true,
        200,
        "Live Streaming recording stopped successfully.",
        stopRecordingResult,
        0,
        fanPointsAwardData
      );
    }
  } catch (error) {
    if (error instanceof AgoraException) {
      return sendResponse(res, false, 503, `Agora error: ${error.message}`);
    } else {
      logger.error(error);
      next(error);
    }
  }
}

exports.getLiveGamesForMobile = async (req, res, next) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 100;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    if (!req.query.eventId) {
      return sendResponse(res, false, 422, "Event Id is required");
    }

    let pipeline = [
      {
        $match: {
          liveStreamStatus: true,
          status: "published",
          eventid: mongoose.Types.ObjectId(req.query.eventId),
        },
      },
      ...pipelineForLiveStream({ eventId: req.query.eventId }),
    ];

    let pipelineForUpdatedStructure = [
      {
        $lookup: {
          from: "videos",
          localField: "_id",
          foreignField: "calendarEventId",
          as: "liveStreamVideos",
          pipeline: [
            {
              $match: {
                liveStreamStatus: true,
              },
            },
          ],
        },
      },
      {
        $unwind: "$liveStreamVideo",
      },
      {
        $match: {
          status: "published",
          eventid: mongoose.Types.ObjectId(req.query.eventId),
        },
      },
      ...pipelineForLiveStream({ eventId: req.query.eventId }),
    ];
    let liveGamesFromOldVersionOfApp = await ScheduleGamesModel.aggregate(
      pipeline
    );
    let liveGamesFromLatestAppVersion = await ScheduleGamesModel.aggregate(
      pipelineForUpdatedStructure
    );

    if (
      liveGamesFromOldVersionOfApp.length < 1 &&
      liveGamesFromLatestAppVersion.length < 1
    ) {
      if (req.route.path == "/getOfflineData/bucket2") {
        return {
          status: false,
          statusCode: 200,
          statusMessage: "No live games Found",
          totalRecords: 0,
        };
      }
      return sendResponse(res, false, 200, "No live games Found");
    }
    let total =
      parseInt(liveGamesFromOldVersionOfApp[0]?.total || 0) +
      parseInt(liveGamesFromLatestAppVersion[0]?.total || 0);

    let liveGames = liveGamesFromOldVersionOfApp
      .concat(liveGamesFromLatestAppVersion)
      .slice(skipData, skipData + limit);

    if (req.route.path == "/getOfflineData/bucket2") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Live games fetched successfully.",
        totalRecords: total,
        data: liveGames,
      };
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
    logger.error(error);
    next(error);
  }
};

exports.updateLocalLiveStreamVideoUrl = async (req, res, next) => {
  try {
    const { calendarEventId, videoId, videoLength, videoResolution, videoUrl } =
      req.body;
    const ok = await updateGameWithLiveStreamDetails({
      scheduleGameId: calendarEventId,
      videoUrl,
    });
    if (!ok) {
      return sendResponse(res, false, 400, "Game not found.");
    }
    await VideoModel.updateOne(
      {
        _id: videoId,
      },
      {
        $set: {
          videoUrl,
          videoLength,
          videoResolution,
        },
      }
    );
    return sendResponse(
      res,
      true,
      200,
      "Local video url updated successfully."
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

const updateGameWithLiveStreamDetails = async ({
  scheduleGameId,
  videoUrl,
}) => {
  const getScheduleData = await ScheduleGamesModel.findOne({
    _id: scheduleGameId,
  })
    .lean()
    .select(["teams", "teamsDetails", "videoUrlStatus"]);
  if (!getScheduleData) {
    return false;
  }
  const checkVideos = await VideoModel.countDocuments({
    calendarEventId: scheduleGameId,
    type: "live",
    liveStreamStatus: true,
  });
  if (checkVideos === 1) {
    const updateData = {
      "teamsDetails.$.videoUrl": videoUrl,
    };
    await ScheduleGamesModel.updateOne(
      {
        _id: scheduleGameId,
        "teamsDetails.teamId": {
          $in: [getScheduleData.teamsDetails[0].teamId],
        },
      },
      {
        $set: {
          ...updateData,
        },
      }
    );
    await ScheduleGamesModel.updateOne(
      {
        _id: scheduleGameId,
        "teamsDetails.teamId": {
          $in: [getScheduleData.teamsDetails[1].teamId],
        },
      },
      {
        $set: {
          ...updateData,
        },
      }
    );
  }
  return true;
};

exports.agoraCallback = async function (req, res, next) {
  try {
    const { body, headers } = req;
    const isNonProductionEnv = body?.isNonProductionEnv;
    if (!isNonProductionEnv && !agoraIsWebhookSignatureValid(body, headers)) {
      return res.status(403).send("Invalid signature");
    }

    const { sid, payload } = body;
    const { cname } = payload;
    if (!sid) {
      logger.warn("Ignoring Agora callback with no sid", { body });
      return res.status(200).send("OK");
    }

    (async () => {
      const video = await VideoModel.findOne({
        liveStreamRecordingSid: sid,
      });
      if (!video) {
        logger.warn("Ignoring Agora callback with unknown sid", { body });
        return;
      }

      const videoUrl = agoraMakeRecordingUrlForChannel({
        sid,
        channelName: cname,
      });

      const { videoLengthInSeconds, videoResolution } =
        await ffprobeForVideoDetails(videoUrl);
      video.videoLength = convertSecondsToHMS(videoLengthInSeconds);
      video.videoLengthInSeconds = videoLengthInSeconds;
      video.videoResolution = videoResolution;

      video.status = "uploaded";

      await video.save();

      logger.info("livestream.agoraCallback: video uploaded", {
        videoId: video._id.toString(),
        videoLengthInSeconds: video.videoLengthInSeconds ?? 0,
        videoResolution: video.videoResolution ?? "720p",
      });
    })();

    if (!isNonProductionEnv) {
      return res.status(200).send("OK");
    }
  } catch (error) {
    logger.error("livestream.agoraCallback: internal error", { error });
    next(error);
  }
};

/**
 * This function is updating the exact timestamp of the broadcaster's channel connection
 * We are using the {broadcasterChannelJoinTimestamp} to calculate the play log mapping with video according to real
 * world timestamp. And to avoid the lag of 2-3 seconds in the play log mapping with the video
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @returns
 */
exports.broadcasterJoinChannelWebhook = async function (req, res, next) {
  try {
    const { ts, channelName } = req.body.payload;
    const video = await VideoModel.findOneAndUpdate(
      {
        liveStreamChannelName: channelName,
        broadcasterChannelJoinTimestamp: { $exists: false }, // adding to make sure  we only update once when a new broadcaster
      },
      {
        $set: {
          broadcasterChannelJoinTimestamp: new Date(ts * 1000),
        },
      },
      { new: true }
    );
    if (!video) {
      logger.warn("Ignoring Agora callback with unknown payload", {
        ts,
        channelName,
      });
      return;
    }
    logger.info(
      "Video Model updated from livestream.broadcasterJoinChannelWebhook",
      {
        ts,
        channelName,
        video,
      }
    );

    return sendResponse(res, true, 200, "OK");
  } catch (error) {
    logger.error("livestream.broadcasterJoinChannelWebhook: internal error", {
      error,
    });
    next(error);
  }
};

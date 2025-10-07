import mongoose from "mongoose";

import {
  removeUndefinedValues,
  removeUndefinedOrBlankValues,
} from "../../helpers/removeUndefinedValues.helper";
import { convertSecondsToHMS } from "../../helpers/time-format";
import { sendResponse } from "../../../v7/helpers/requestHandler.helper";
import { uploadVideoUrl } from "../../../v7/helpers/scoreboard.helper";
import ScheduleGamesModel from "../../../v7/modules/schedulegames/schedulegames.model";
import VideoModel from "../../../v7/modules/scoreboard/video.model";
import TeamModel from "../../../v7/modules/teams/team.model";
import logger from "../../../../app-config/utills/winston.util";

import { Response, NextFunction } from "express";
import { ValidatedRequest } from "../../../v7/routes";

/**
 * This is the frontend informing us that it is starting a local
 * video recording.  This could be one of two things:
 * 1. The HD recording that we take at the same time as live-streaming.
 * 2. A local-only recording with no live stream.
 *
 * In either case, we create a VideoModel to represent the ongoing recording,
 * so that other users can see that a recording is being taken.  This also
 * provides the ID needed for uploading the thumbnail and video chunks once
 * the recording is finished.
 *
 * Note that this call is nothing to do with live-streaming (i.e. it doesn't
 * call Agora). The frontend uses livestream/startRecording to handle the
 * live-stream aspects.
 */
export const startLocalRecording = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const { gameId, videoType, liveStreamVideoId, teamId, deviceId } =
      req.validated;
    const userId = req.user.id;

    const game = await ScheduleGamesModel.findById(gameId);
    if (!game) {
      logger.warn(`livestream.startLocalRecording: invalid scheduleGameId`, {
        gameId,
      });
      return sendResponse(res, false, 422, "Invalid gameId");
    }

    const liveStreamVideo = liveStreamVideoId
      ? await VideoModel.findById(liveStreamVideoId).lean()
      : undefined;
    if (liveStreamVideoId && !liveStreamVideo) {
      logger.warn("livestream.startLocalRecording: invalid liveStreamVideoId", {
        gameId,
      });
      return sendResponse(res, false, 422, "Invalid liveStreamVideoId");
    }

    const videoData = removeUndefinedOrBlankValues({
      calendarEventId: gameId,
      isLocalySaved: true,
      recordedById: userId,
      status: "recordingInProgress",
      teamId: teamId || liveStreamVideo?.teamId,
      deviceId,
      teamIds: game.teams?.map((x: { teamid: string }) => x?.teamid).filter(Boolean),
      type: videoType,
      videoLogs: req.validated.videoLogs || {},
    });
    if (liveStreamVideoId) {
      videoData["liveStreamVideoId"] = liveStreamVideoId;
    }
    const video = await VideoModel.create(videoData);
    const videoId = video._id;

    logger.info(
      `livestream.startLocalRecording: user ${userId} created video ${videoId}`
    );

    return sendResponse(res, true, 200, "OK", video);
  } catch (error) {
    logger.error(`livestream.startLocalRecording: failed: ${error}`);
    next(error);
  }
};

/**
 * See startLocalRecording above.
 *
 * Note that unlike livestream/stopRecording, this call does not create
 * a VideoModel if one does not yet exist; the frontend must provide an ID
 * to a valid VideoModel here.
 */
export const stopLocalRecording = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const videoId = req.body.videoId;
    const video = await VideoModel.findByIdAndUpdate(
      new mongoose.Types.ObjectId(videoId),
      {
        $set: {
          status: "pending",
          updatedAt: Date.now(),
        },
      },
      { new: true }
    );

    if (!video) {
      throw new TypeError();
    }

    return sendResponse(res, true, 200, "OK", video);
  } catch (error) {
    if (error instanceof TypeError) {
      return sendResponse(res, false, 404, "Not Found");
    }
    logger.error(`livestream.stopLocalRecording: failed: ${error}`);
    next(error);
  }
};

export const updateFinalVideoUrl = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const { gameId, videoId, videoLengthInSeconds, videoType, ...rest } =
      req.validated;
    /*
    In library add video we are receiving teamid in gameId params hence to avoid breaking of existing implementation we added these check
    ticket link:- https://app.asana.com/0/1204639409389997/1206874346578004
    */
    const teamData = await TeamModel.findById(gameId);
    if (teamData) {
      return sendResponse(res, true, 200, "OK", teamData, 0, {
        msg: `You have earned 0 fan awards!`,
        fanPoints: 0,
      });
    }
    const userId = req.user.id;
    const video = await findOrCreateVideo({
      gameId,
      videoType,
      videoId,
      videoLogs: req.validated.videoLogs || {},
    });
    if (!video) {
      logger.warn("livestream.updateFinalVideoUrl: video not found", {
        gameId,
        videoType,
        videoId,
      });
      return sendResponse(res, false, 404, "Not Found");
    }

    const videoData = removeUndefinedValues({
      ...rest,
      calendarEventId: gameId,
      videoId: video._id,
      videoLength: convertSecondsToHMS(videoLengthInSeconds),
      videoLengthInSeconds,
      type: videoType,
      recordedById: userId,
    });
    const savedVideo = await uploadVideoUrl(videoData);
    const { status, statusCode, statusMessage, data, fanPointAward } =
      savedVideo;
    if (!status) {
      logger.warn("livestream.updateFinalVideoUrl: uploadVideoUrl failed", {
        statusCode,
        statusMessage,
      });
      return sendResponse(
        res,
        status,
        statusCode,
        statusMessage,
        data,
        0,
        fanPointAward
      );
    }

    return sendResponse(res, true, 200, "OK", data, 0, fanPointAward);
  } catch (error) {
    logger.error("livestream.updateFinalVideoUrl: failed", { error });
    next(error);
  }
};

export const getLiveStreamsForGame = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  const { gameId } = req.params;
  try {
    const videos = await VideoModel.find({
      calendarEventId: gameId,
      type: "live",
      liveStreamStatus: true,
    })
      .select("-__v")
      .sort({ createdAt: -1 })
      .lean();

    return sendResponse(res, true, 200, "OK", videos, videos.length);
  } catch (error) {
    next(error);
  }
};

function findOrCreateVideo({ gameId, videoType, videoId, videoLogs = {} }: {
  gameId: mongoose.Types.ObjectId, videoType: string, videoId: mongoose.Types.ObjectId, videoLogs: any
}) {
  if (videoId) {
    return VideoModel.findById(videoId).exec();
  } else {
    return VideoModel.create({
      calendarEventId: gameId,
      type: videoType,
      videoLogs,
    });
  }
}

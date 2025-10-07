const Joi = require("joi");

exports.startLocalRecordingSchema = Joi.object({
  gameId: Joi.string().required(),
  videoType: Joi.string().required().allow("live", "recorded").only(),
  liveStreamVideoId: Joi.string().optional().allow(""),
  teamId: Joi.string().optional().allow(""),
  deviceId: Joi.string().optional().allow(""),
  videoLogs: Joi.object().optional(),
});

exports.stopLocalRecordingSchema = Joi.object({
  videoId: Joi.string().required(),
  videoLogs: Joi.object().optional(),
});

exports.updateFinalVideoUrlSchema = Joi.object({
  gameId: Joi.string().required(),
  teamId: Joi.string().optional().allow(""),
  /**
   * Setting this should be strongly preferred.  This is allowed to be
   * optional because if the network is down at the time we start
   * recording, the frontend might not have a videoId assigned.  In that case,
   * we create a Video model during this call.  Normally, we expect to have
   * created the Video model earlier, because that way we get tracking through
   * the process and other users can see that the upload is in progress.
   */
  videoId: Joi.string().optional().allow(""),

  /**
   * Not sure why this is so late in the process.  Would prefer to move it
   * earlier so that users see the thumbnail even while the video is uploading.
   */
  thumbnailURL: Joi.string().optional().allow(""),

  videoLengthInSeconds: Joi.number().required(),
  videoResolution: Joi.string().required(),
  videoType: Joi.string().required().allow("live", "recorded", "reel").only(),
  videoUrl: Joi.string().required(),
  videoMetaData: Joi.object({
    videoStartTime: Joi.string().optional().allow(""),
    videoStopTime: Joi.string().optional().allow(""),
    videoPauses: Joi.array().items(
      Joi.object({
        pauseRealTime: Joi.string().optional().allow(""),
        resumeRealTime: Joi.string().optional().allow(""),
      })
    ),
  }).optional(),
  /**
   *  Making it optional to allow video uploads for library that is failing due to incomplete Reel Builder changes in iOS
   * Reference ticket https://app.asana.com/0/1207268942974992/1206928096907671/f
   */

  deviceId: Joi.string().optional().allow(""),
  videoLogs: Joi.object().optional(),
});

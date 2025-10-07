const VideoModel = require("../../../v7/modules/scoreboard/video.model");

const {
  removeUndefinedValues,
} = require("../../helpers/removeUndefinedValues.helper");
const { convertSecondsToHMS } = require("../../helpers/time-format");

/**
 * Create an entry in the video table.
 *
 * This is normally only used for video uploads from a fixed video file
 * (e.g. out of the user's camera roll). For recordings, we use the APIs under
 * the /livestream route.
 *
 * It is possible for this to be called for a recording if the initial
 * startRecording / startLocalRecording call failed (e.g. the user was
 * offline at the time). In that case, the frontend will use this API to
 * get a videoId as soon as possible.
 *
 * @param {string} gameId
 * @param {"live"|"recorded"} videoType
 * @param {number} [videoLengthInSeconds]
 * @param {"pending"} [status]
 * @param {string} [deviceId]
 * @param {string} userId
 */
function createVideo(
  { gameId, deviceId, videoType, videoLengthInSeconds, status },
  userId
) {
  const data = removeUndefinedValues({
    calendarEventId: gameId,
    type: videoType,
    recordedById: userId,
    videoLengthInSeconds,
    status,
    deviceId,
  });
  if (videoLengthInSeconds) {
    data.videoLength = convertSecondsToHMS(videoLengthInSeconds);
  }
  return VideoModel.create(data);
}

module.exports = {
  createVideo,
};

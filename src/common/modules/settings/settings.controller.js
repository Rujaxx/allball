const { sendResponse } = require("../../../v7/helpers/requestHandler.helper");
const {
  FRONTEND_APP_URL,
} = require("../../../../app-config/config/app.config");

async function getSettings(req, res, next) {
  try {
    const response = {
      frontendAppUrl: FRONTEND_APP_URL,
      /**
       * This advertises to the frontend that this server supports multiple
       * live streams for the one game.  This necessitates a change to the
       * channelName that the frontend computes (to add a device ID to make
       * it unique) and older servers are confused by that.
       *
       * Since they came out at the same time, this also advertises the
       * presence of:
       *   o  GET /livestream/liveStreamsForGame
       *   o  POST /livestream/startLocalRecording
       *   o  POST /livestream/stopLocalRecording
       *   o  POST /livestream/updateFinalVideoUrl
       */
      isMultiLiveStreamSupported: true,
    };
    return sendResponse(res, true, 200, "OK", response);
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getSettings,
};

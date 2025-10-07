const { sendResponse } = require("../../../v7/helpers/requestHandler.helper");
const VideoModel = require("../../../v7/modules/scoreboard/video.model");

const { createVideo } = require("./videoManagement");

const logger = require("../../../v7/utils/winston.util").default;

exports.createVideo = async (req, res, next) => {
  const userId = req.user.id;
  try {
    // Patch to fix ios production build as it is sending incorrect videoType
    if (req.validated.videoType === "reel") {
      req.validated.videoType = "recorded";
    }
    const model = await createVideo(req.validated, userId);
    return sendResponse(res, true, 200, "OK", model);
  } catch (error) {
    logger.error("createVideo", { error });
    next(error);
  }
};

exports.patchVideo = async (req, res, next) => {
  const id = req.params.id;
  try {
    const patch = req.validated;
    if (Object.keys(patch).length === 0) {
      return sendResponse(res, true, 422, "No fields to patch");
    }
    const model = await VideoModel.findByIdAndUpdate(id, patch, { new: true });
    if (model) {
      return sendResponse(res, true, 200, "OK", model);
    } else {
      return sendResponse(res, false, 404, "Not Found");
    }
  } catch (error) {
    logger.error(`patchVideo(${id})`, { error });
    next(error);
  }
};

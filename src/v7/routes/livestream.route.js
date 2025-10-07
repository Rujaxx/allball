const express = require("express");
const router = express.Router();
const {
  validateSchema,
} = require("../../common/middlewares/schema.middleware");
const {
  validateIdParam,
} = require("../../common/middlewares/validateId.middleware");
const {
  startLocalRecordingSchema,
  stopLocalRecordingSchema,
  updateFinalVideoUrlSchema,
} = require("../../common/validationSchema/livestream-schema");
const { authenticated } = require("../middlewares/authenticated.middleware");
const liveStreamController = require("../modules/livestream/livestream.controller");
const liveStreamCommonController = require("../../common/modules/livestream/livestream.controller");

router.post("/generateAccessToken", liveStreamController.generateToken);
router.post(
  "/startRecording",
  authenticated,
  liveStreamController.startRecording
);
router.post(
  "/stopRecording",
  authenticated,
  liveStreamController.stopRecording
);

router.post(
  "/stopRecordingv7",
  authenticated,
  liveStreamController.stopRecordingv7
);

router.post(
  "/stopRecordingTesting",
  authenticated,
  liveStreamController.stopRecordingTesting
);

router.post(
  "/startLocalRecording",
  authenticated,
  validateSchema(startLocalRecordingSchema),
  liveStreamCommonController.startLocalRecording
);
router.post(
  "/stopLocalRecording",
  authenticated,
  validateSchema(stopLocalRecordingSchema),
  liveStreamCommonController.stopLocalRecording
);

router.post(
  "/updateFinalVideoUrl",
  authenticated,
  validateSchema(updateFinalVideoUrlSchema),
  liveStreamCommonController.updateFinalVideoUrl
);

router.get(
  "/getLiveGamesForMobile",
  authenticated,
  liveStreamController.getLiveGamesForMobile
);

router.get(
  "/liveStreamsForGame/:gameId",
  authenticated,
  validateIdParam("gameId"),
  liveStreamCommonController.getLiveStreamsForGame
);

router.put(
  "/updateLocalLiveStreamVideoUrl",
  authenticated,
  liveStreamController.updateLocalLiveStreamVideoUrl
);
router.post("/agoraCallback", liveStreamController.agoraCallback);

router.post(
  "/broadcasterJoinChannelWebhook",
  liveStreamController.broadcasterJoinChannelWebhook
);
module.exports = router;

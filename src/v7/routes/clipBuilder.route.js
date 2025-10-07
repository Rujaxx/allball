const express = require("express");
const router = express.Router();
const clipBuilderController = require("../modules/clipBuilder/clipBuilder.controller");
const clipBuilderCommonController = require("../../common/modules/clipBuilder/clipBuilder.controller");
const { authenticated } = require("../middlewares/authenticated.middleware");

router.get(
  "/getAllGameSummary",
  authenticated,
  clipBuilderController.getAllGameSummary
);

router.get(
  "/getGlobalTeamPlayers",
  authenticated,
  clipBuilderController.getGlobalTeamPlayers
);

router.get(
  "/getAllGameTeams",
  authenticated,
  clipBuilderCommonController.getAllGameTeams
);

router.get("/getStatTypes", authenticated, clipBuilderController.getStatTypes);
router.get(
  "/getAllReelsOfAUser",
  authenticated,
  clipBuilderController.getAllReelsOfAUser
);
router.get(
  "/getAllReelsOfATeam",
  authenticated,
  clipBuilderController.getAllReelsOfATeam
);

router.put("/editClip", authenticated, clipBuilderController.editClip);
router.put(
  "/shareReelToATeam",
  authenticated,
  clipBuilderController.shareReelToATeam
);
router.put(
  "/updateReelViews",
  authenticated,
  clipBuilderController.updateReelViews
);

router.put(
  "/editReelBuilder",
  authenticated,
  clipBuilderController.editReelBuilder
);
router.post("/addToClip", authenticated, clipBuilderController.addToClip);
router.get("/getClips", authenticated, clipBuilderController.getClips);
router.get(
  "/getReelDetails",
  authenticated,
  clipBuilderController.getReelDetails
);

router.delete(
  "/deleteClipFromReelBuilder",
  authenticated,
  clipBuilderController.removeStatFromCart
);
router.get("/getMusic", authenticated, clipBuilderController.getMusic);
router.put("/confirmStat", authenticated, clipBuilderController.confirmStat);
router.put(
  "/addMusicToReel",
  authenticated,
  clipBuilderController.addMusicToReel
);
router.put(
  "/likeDislikeReel",
  authenticated,
  clipBuilderController.likeDislikeReel
);
router.post(
  "/uploadUserSpecificMusic",
  authenticated,
  clipBuilderController.uploadMusic
);
router.get(
  "/getGlobalFilterAndAddThemToReel",
  authenticated,
  clipBuilderController.getGlobalFilterAndAddThemToReel
);
router.get(
  "/getGameFilmList",
  authenticated,
  clipBuilderController.getGameFilmList
);
router.get(
  "/getGameFilmListv7",
  authenticated,
  clipBuilderController.getGameFilmListv7
);
router.delete("/deleteVideo", authenticated, clipBuilderController.deleteVideo);
router.put(
  "/makePrimaryVideo",
  authenticated,
  clipBuilderController.makePrimaryVideo
);
router.put(
  "/makePrimaryVideov7",
  authenticated,
  clipBuilderController.makePrimaryVideov7
);
router.get("/previewReel", authenticated, clipBuilderController.previewReel);

router.delete(
  "/deleteAllClips",
  authenticated,
  clipBuilderController.deleteAllClips
);
router.post(
  "/uploadThumbnail",
  authenticated,
  clipBuilderController.uploadThumbnail
);
router.get(
  "/getAllReelsOfAGame",
  authenticated,
  clipBuilderController.getAllReelsOfAGame
);
router.post(
  "/reelCompletedNotification",
  clipBuilderController.reelCompletedNotification
);

router.post(
  "/lambdaReelGeneration",
  authenticated,
  clipBuilderController.lambdaReelGeneration
);

router.post("/confirmReel", authenticated, clipBuilderController.confirmReel);

router.delete(
  "/deleteDraftClips",
  authenticated,
  clipBuilderController.deleteDraftClips
);

module.exports = router;

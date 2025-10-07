const express = require("express");
const router = express.Router();
const uploadControllers = require("../modules/upload/upload");
const { authenticated } = require("../middlewares/authenticated.middleware");

const {
  uploadValidation,
  uploadTypeValidation,
  uploadVideoValidation,
  uploadAudioValidation,
} = require("../validationSchema/upload-schema");

router.post(
  "/single",
  authenticated,
  uploadTypeValidation,
  uploadValidation,
  uploadControllers.upload
);

router.post(
  "/multi",
  authenticated,
  uploadTypeValidation,
  uploadValidation,
  uploadControllers.upload
);

router.post(
  "/multi/video",
  authenticated,
  uploadVideoValidation,
  uploadControllers.uploadMultiVideo
);
router.post(
  "/single/video",
  authenticated,
  uploadVideoValidation,
  uploadControllers.uploadMultiVideo
);

router.post(
  "/single/audio",
  authenticated,
  uploadAudioValidation,
  uploadControllers.upload
);

router.post(
  "/getSignedUrls",
  authenticated,
  uploadControllers.uploadAndGetSignedUrls
);
router.post(
  "/getFinalVideoUrl",
  authenticated,
  uploadControllers.finalUploadUrl
);

router.post(
  "/waiver",
  authenticated,
  uploadTypeValidation,
  uploadValidation,
  uploadControllers.upload
);

module.exports = router;

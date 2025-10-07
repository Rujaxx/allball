const express = require("express");
const router = express.Router();

const {
  authenticated,
} = require("../../v7/middlewares/authenticated.middleware");
const { validateSchema } = require("../middlewares/schema.middleware");
const {
  validateIdParam,
  validateIdBody,
} = require("../middlewares/validateId.middleware");
const videoController = require("../modules/video/video.controller");
const {
  createVideoSchema,
  patchVideoSchema,
} = require("../validationSchema/video-schema");

router.post(
  "/",
  authenticated,
  validateSchema(createVideoSchema),
  validateIdBody("gameId"),
  videoController.createVideo
);

router.patch(
  "/:id",
  authenticated,
  validateIdParam("id"),
  validateSchema(patchVideoSchema),
  videoController.patchVideo
);

module.exports = router;

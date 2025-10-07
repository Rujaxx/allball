const express = require("express");
const router = express.Router();

const {
  authenticated,
} = require("../../v7/middlewares/authenticated.middleware");
const { validateSchema } = require("../middlewares/schema.middleware");
const debuggingController = require("../modules/debugging/debugging.controller");
const { logMessageSchema } = require("../validationSchema/debugging-schema");

router.post(
  "/logMessage",
  authenticated,
  validateSchema(logMessageSchema),
  debuggingController.postLogMessage
);

module.exports = router;

const express = require("express");
const router = express.Router();
const notificationPreferenceController = require("../modules/notificationPreferences/notificationPreference.controller");

const { authenticated } = require("../middlewares/authenticated.middleware");

router.put(
  "/updateNotificationPreferences",
  authenticated,
  notificationPreferenceController.updateNotificationPreferences
);

router.get(
  "/getNotificationPreferences",
  authenticated,
  notificationPreferenceController.getNotificationPreferences
);

module.exports = router;

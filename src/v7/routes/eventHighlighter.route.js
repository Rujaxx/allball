const express = require("express");
const router = express.Router();
const eventHighlighterController = require("../modules/eventHighlighter/eventHighlighter.controller");
const { authenticated } = require("../middlewares/authenticated.middleware");

router.post(
  "/addHighlighter",
  authenticated,
  eventHighlighterController.addHighlighterForEvent
);

router.get(
  "/getHighlighter",
  authenticated,
  eventHighlighterController.getHighlighterByEventId
);

module.exports = router;

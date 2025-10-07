const eventHighlighterModel = require("./eventHighlighter.model");
const { sendResponse } = require("../../helpers/requestHandler.helper");
const logger = require("../../../../app-config/utills/winston.util");

exports.addHighlighterForEvent = async (req, res, next) => {
  try {
    const { eventId, highlightColorHex, fontColorHex, label, id } = req.body;

    if (!eventId) {
      return sendResponse(res, false, 422, "eventId is required");
    }

    if (id && id != "") {
      let highlightExists = await eventHighlighterModel.findById(id);
      if (!highlightExists)
        return sendResponse(res, true, 200, "Highlight does not exits.");
      let result = await eventHighlighterModel.findOneAndUpdate(
        { _id: id },
        {
          $set: {
            highlightColorHex: highlightColorHex,
            fontColorHex: fontColorHex,
            label: label,
          },
        },
        { upsert: false, new: true }
      );

      return sendResponse(
        res,
        true,
        200,
        "Highlighter updated successfully.",
        result
      );
    }
    const existingHighlight = await eventHighlighterModel.findOne({
      eventId: eventId,
      label: label,
    });

    if (existingHighlight) {
      return sendResponse(
        res,
        false,
        422,
        "Highlight with the same label for this event already exists."
      );
    }
    const newHighlight = {
      eventId: eventId,
      highlightColorHex: highlightColorHex,
      fontColorHex: fontColorHex,
      label: label,
    };
    const result = await eventHighlighterModel.create(newHighlight);
    return sendResponse(
      res,
      true,
      200,
      "Highlight added successfully.",
      result
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

exports.getHighlighterByEventId = async (req, res, next) => {
  try {
    if (!req.query.eventId) {
      return sendResponse(res, false, 422, "eventId is required");
    }

    const getEventHighlighterData = await eventHighlighterModel.find({
      eventId: req.query.eventId,
    });
    if (getEventHighlighterData.length === 0) {
      return sendResponse(res, true, 200, "no data found");
    }

    return sendResponse(
      res,
      true,
      200,
      "Highlight fetched successfully.",
      getEventHighlighterData,
      getEventHighlighterData.length
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

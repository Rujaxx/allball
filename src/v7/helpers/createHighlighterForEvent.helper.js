const eventHighlighterModel = require("../modules/eventHighlighter/eventHighlighter.model");

const createHighlightForEvent = async (eventId) => {
  try {
    let data = [
      "rgba(255, 0, 0, 1)",
      "rgba(218, 150, 148, 1)",
      "rgba(255, 192, 0, 1)",
      "rgba(255, 255, 0, 1)",
      "rgba(0, 176, 80, 1)",
      "rgba(196, 215, 155, 1)",
      "rgba(0, 176, 240, 1)",
      "rgba(146, 205, 220, 1)",
      "rgba(0, 112, 192, 1)",
      "rgba(149, 179, 215, 1)",
      "rgba(112, 48, 160, 1)",
      "rgba(177, 160, 199, 1)",
    ];
    for (let j = 0; j < data.length; j++) {
      await eventHighlighterModel.create({
        eventId: eventId,
        highlightColorHex: data[j],
        fontColorHex: "rgba(0, 0, 0, 1)",
      });
    }
  } catch (error) {
    throw new Error(error.message || "Something went wrong");
  }
};

module.exports = { createHighlightForEvent };

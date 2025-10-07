const mongoose = require("mongoose");

const EventRegistration = require("../../v7/modules/eventRegistration/eventRegistration.model").default;

const { makeSetUnset } = require("../helpers/mongo-utils");

function updateTeamStandings(eventIdStr, teamIdStr, params) {
  const eventId = mongoose.Types.ObjectId(eventIdStr);
  const teamId = mongoose.Types.ObjectId(teamIdStr);

  const [s, u] = makeSetUnset(params);

  return EventRegistration.findOneAndUpdate(
    {
      event: eventId,
      team: teamId,
    },
    {
      $set: s,
      $unset: u,
    },
    { new: true }
  );
}

module.exports = {
  updateTeamStandings,
};

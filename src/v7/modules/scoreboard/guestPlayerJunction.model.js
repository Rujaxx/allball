const mongoose = require("mongoose");
const guestPlayerSchema = new mongoose.Schema(
    {
        eventId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "schedulegames"
          },
        guestPlayerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "teamRole"
          },
    },
    {
      timestamps: true,
    }
  );

  const guestPlayerJunction =
  mongoose.models.guestPlayerJunction ||
  mongoose.model("guestPlayerJunction", guestPlayerSchema);

module.exports = guestPlayerJunction;
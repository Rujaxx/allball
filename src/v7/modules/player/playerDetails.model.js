const mongoose = require("mongoose");
const playerDetailsSchema = new mongoose.Schema(
  {
    position: {
      type: String,
    },
    positionPlayed: {
      type: [String],
    },
    playerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    jerseyNumberPerferences: {
      type: [String],
    },
    jerseyNumber: {
      type: String,
    },
    grade: {
      type: String,
    },
    teamId: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "team",
      },
    ],
    shirtSize: {
      type: String,
    },
    waistSize: {
      type: String,
    },
    classOf: {
      type: String,
    },
    favCollegeTeam: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    favNbaTeam: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    favActivePlayer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    favAllTimePlayer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    documents: {
      birthCertificate: {
        type: String,
      },
      gradeVerfication: {
        type: String,
      },
      permissionSlip: {
        type: String,
      },
      auuCard: {
        type: String,
      },
      waiver: {
        type: String,
      },
      vaccineCard: {
        type: String,
      },
    },
  },
  {
    timestamps: true,
  }
);

const playerDetails =
  mongoose.models.playerDetails ||
  mongoose.model("playerDetails", playerDetailsSchema);

module.exports = playerDetails;

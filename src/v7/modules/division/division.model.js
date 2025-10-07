const mongoose = require("mongoose");
const divisonSchema = new mongoose.Schema(
  {
    divisionName: {
      type: String,
    },
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
    },
    gender: {
      type: String,
      enum: ["Male", "Female"],
    },
    basedOn: {
      type: String,
    },
    minAge: {
      type: String,
    },
    maxAge: {
      type: String,
    },
    cost: {
      type: String,
    },
    baseCost: {
      type: Number,
    },
    referees: {
      type: String,
    },
    statMgrs: {
      type: String,
    },
    clockMgrs: {
      type: String,
    },
    level: {
      type: String,
    },
    isDelete: {
      type: Boolean,
      default: false,
    },
    createdBy: {
      type: mongoose.Types.ObjectId,
      ref: "user",
    },
    updatedBy: {
      type: mongoose.Types.ObjectId,
      ref: "user",
    },
    customName: {},
    customDivision: {
      type: Boolean,
      default: false,
    },
    selectedLevel: {
      type: String,
      default: "",
    },
    divisionGameDuration: {
      type: Number,
    },
  },
  {
    timestamps: true,
  }
);

divisonSchema.index({ eventId: -1 });
divisonSchema.index({ gender: -1 });
divisonSchema.index({ level: -1 });
divisonSchema.index({ isDelete: -1 });

divisonSchema.pre("save", function () {
  if (this.basedOn === "grade") {
    if (this.minAge === this.maxAge) {
      this.divisionName =
        this.gender + " " + "Grade" + " " + this.minAge + " " + this.level;
      return;
    }

    this.divisionName =
      this.gender +
      " " +
      "Grade" +
      " " +
      this.minAge +
      "-" +
      this.maxAge +
      " " +
      this.level;
  } else {
    if (this.minAge === this.maxAge) {
      this.divisionName = this.gender + " " + this.minAge + " " + this.level;
      return;
    }

    this.divisionName =
      this.gender + " " + this.minAge + "-" + this.maxAge + " " + this.level;
  }
});

const division =
  mongoose.models.division || mongoose.model("division", divisonSchema);

module.exports = division;

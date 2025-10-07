import mongoose from "mongoose";
import sportsData from "../../seeder/sport.seeder";
const coachEventSchema = new mongoose.Schema(
  {
    coachId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    eventName: {
      type: String,
    },
    eventType: {
      type: String,
      enum: ["practice", "game", "activity"],
      // index: true,
    },
    sportId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "sport",
      default: sportsData[0]._id,
    },
    myTeam: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    opponentTeamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    opponentTeam: {
      type: String,
    },
    going: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "user",
      },
    ],
    notGoing: [
      {
        id: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "user",
        },
        reason: {
          type: String,
        },
      },
    ],
    mayBe: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "user",
      },
    ],
    date: {
      type: Date,
    },
    timestampDate: {
      type: Date,
      index: true,
    },
    arrivalTime: {
      type: String,
      lowercase: true,
      trim: true,
    },
    startTime: {
      type: String,
      lowercase: true,
      trim: true,
      index: true,
    },
    startTimestamp: {
      type: Date,
      index: true,
    },
    endTimestamp: {
      type: Date,
      index: true,
    },
    timezone: {
      type: Object,
    },
    endTime: {
      type: String,
      lowercase: true,
      trim: true,
    },
    jerseyColor: {
      type: String,
      default: "N/A",
    },
    prePractice: {
      type: String,
      default: "",
    },
    postPractice: {
      type: String,
      default: "",
    },
    location: {
      // GeoJSON Point
      type: {
        type: String,
        enum: ["Point"],
      },
      coordinates: {
        type: [Number],
        index: "2dsphere",
      },
    },
    landmarkLocation: {
      type: String,
    },
    address: {
      type: Object,
    },
    recurring: {
      type: Object,
    },
    pushNotification: {
      type: Boolean,
      default: false,
    },
    pushNotificationMessage: {
      type: String,
      default: "",
      trim: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    parentEvent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "coachEvent",
    },
    courtid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "courts",
      required: false,
      set: (v: string | mongoose.Types.ObjectId) => (v === "" ? null : v),
    },
    courtName: {
      type: String,
      default:""
    },
  },
  {
    timestamps: true,
  }
);
coachEventSchema.index({ myTeam: -1 });
coachEventSchema.index({ eventType: -1 });
coachEventSchema.index({ date: -1 });
const coachEvent =
  mongoose.models.coachEvent || mongoose.model("coachEvent", coachEventSchema);

export default coachEvent;

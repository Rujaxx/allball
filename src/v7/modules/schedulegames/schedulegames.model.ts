import mongoose, { Schema, InferSchemaType } from "mongoose";
import moment from "moment";
import momentTz from "moment-timezone";
import EventModel from "../event/event.model";
import GameModel from "../game/game.model";
import { getPairName } from "../../helpers/getScheduledPairName";
import { getTimezoneValues } from "../../helpers/timezone.helper";
import { DEFAULT_TIMEZONE_OBJECT } from "../../config/constants";

const schedulegames = new mongoose.Schema(
  {
    eventid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
    },
    pairname: {
      type: String,
    },
    teams: [
      {
        teamid: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "team",
        },
        home: {
          type: Boolean,
          default: false,
        },
        score: {
          type: Number,
          default: 0,
        },
        won: {
          type: Boolean,
          default: false,
        },
      },
    ],
    divisionid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "division",
    },
    restrictionStatusId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "restrictionStatus",
    },
    date: {
      type: Date,
    },
    timestampDate: {
      type: Date,
    },
    timeslotTimestamp: {
      type: Date,
    },
    timeslot: {
      type: String,
      lowercase: true,
      trim: true,
    },
    startTimestamp: {
      type: Date,
    },
    startTime: {
      type: String,
      trim: true,
      lowercase: true,
    },
    endTime: {
      type: String,
      trim: true,
      lowercase: true,
    },
    endTimestamp: {
      type: Date,
    },
    arrivalTime: {
      type: String,
      trim: true,
      lowercase: true,
    },
    pushNotification: {
      type: Boolean,
      default: false,
    },
    pushNotificationMessage: {
      type: String,
      default: "",
    },
    homeMyTeam: {
      type: Boolean,
      default: false,
    },
    eventName: {
      type: String,
    },
    venueid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "venue",
    },
    courtid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "court",
    },
    staffRequirementdetail: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "staffRequirements",
    },
    status: {
      type: String,
      enum: ["draft", "published", "publishedDraft"],
      default: "draft",
    },
    publishedOn: {
      type: Date,
    },
    autoschedule: {
      type: Boolean,
      default: false,
    },
    teamsDetails: [
      {
        teamId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "team",
        },
        jerseyColor: {
          type: String,
          default: "",
        },
        isOpponentSelectedStat: {
          type: Boolean,
          default: false,
        },
        preGameNotes: {
          type: String,
          default: "",
        },
        postGameNotes: {
          type: String,
          default: "",
        },
        coachId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "user",
        },
        postCoachId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "user",
        },
        offensive: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "user",
        },
        defensive: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "user",
        },
        offensiveBonusPoints: {
          type: String,
          default: "",
        },
        defensiveBonusPoints: {
          type: String,
          default: "",
        },
        videoUrl: {
          type: String,
          default: "",
          trim: true,
        },
        videoUrlStatus: {
          type: Boolean,
          default: false,
        },
        isVideoConfirmed: {
          type: Boolean,
          default: false,
        },
      },
    ],
    manual: {
      type: Boolean,
      default: false,
    },
    isPracticeGame: {
      type: Boolean,
      default: false,
    },
    isHomeExhibition: {
      type: Boolean,
      default: false,
    },
    isAwayExhibition: {
      type: Boolean,
      default: false,
    },
    isCoachUpdatedScore: {
      type: Boolean,
      default: false,
    },
    isMobileCoachUpdatedScore: {
      type: Boolean,
      default: false,
    },
    isGameCompleted: {
      type: Boolean,
      default: false,
    },
    isGameTie: {
      type: Boolean,
      default: false,
    },
    liveStreamChannelName: {
      type: String,
      default: "",
    },
    liveStreamStartDate: {
      type: Date,
    },
    liveStreamStatus: {
      type: Boolean,
      default: false,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user", //DISCUSS WHETHER USER OR PROFILE
    },
    liveStreamRecordedBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "profiles",
      },
    ],
    //Need to handle one case where user is in both team so need to save teamId
    liveStreamRecordedTeamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team", //
    },
    timezone: {
      type: Object,
    },
    gridTimeSlot: {
      type: String,
      lowercase: true,
      trim: true,
    },
    mobileOverRide: {
      type: String,
      lowercase: true,
      trim: true,
    },
    awayDivisionid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "division",
    },
    isMoved: {
      type: Boolean,
      default: false,
    },
    previousPublishedGameId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    isAutoStatTimerStarted: {
      type: Boolean,
      default: false,
    },
    leftCellHighlighterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "eventHighlighter",
      set: (value: string | mongoose.Types.ObjectId) => (value === "" ? null : value),
    },
    rightCellHighlighterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "eventHighlighter",
      set: (value: string | mongoose.Types.ObjectId) => (value === "" ? null : value),
    },
    isPairUp: {
      type: Boolean,
      default: true,
    },

    // Brackets

    bracketId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "bracket",
      index: true,
    },
    groupId: { type: mongoose.Schema.Types.ObjectId }, // ref to bracket.groups
    roundId: { type: mongoose.Schema.Types.ObjectId }, // ref to bracket.rounds

    /**
     * The number of this game within the bracket round (i.e. position from
     * the top on the bracket display).  1-based.
     */
    gameInRoundNumber: { type: Number },

    /**
     * The number of this game within the full bracket (i.e. unique within the
     * bracket).  1-based.
     */
    gameInBracketNumber: { type: Number },

    /**
     * Number of the group. Equal to
     * bracket[bracketId].groups[groupId].number.
     *
     * Broken out here for frontend display (it makes it possible to
     * identify the consolation final or loser bracket).  1-based.
     *
     * For compat with legacy DB entries, assume this is 1 if it is missing.
     * (Early tournaments only had 1 group.)
     */
    groupNumber: { type: Number },

    /**
     * Number of the round. Equal to
     * bracket[bracketId].rounds[roundId].number.
     *
     * Broken out here for filtering in the scheduler grid and display in the
     * mobile apps.  1-based.
     */
    roundNumber: { type: Number },

    /**
     * Number of rounds in the group. Equal to
     * bracket[bracketId].rounds.filter((r) => r.groupId === groupId).length.
     *
     * Broken out here for frontend display (it makes it possible to
     * determine whether this is a final, semi-final, etc).
     *
     * Note that this name is also used by brackets-viewer for the same
     * thing, so you see it in the response from brackets-manager.
     */
    roundCount: { type: Number },

    /**
     * The GameModel that was used as the source for this scheduling data.
     *
     * Only set for tournament games (though I don't know why it isn't needed
     * for regular games, it seems like it would be useful).
     */
    gameId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "game",
      index: true,
    },
    //To know the Practice game id recurring or not
    recurring: {
      type: Object,
    },
    //To know parent event, from which recurring games created
    parentEvent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    // To track game history in draft mode
    gameHistory: {
      type: Array,
      default: [],
    },
    // Lateset edit changes of publishedGame in draft mode
    latestEdit: {
      type: Object,
    },

    /**
     * A placeholder game has the bracketId, divisionId fields set so that
     * it appears in the user's schedule, but it doesn't have real bracket
     * details and it doesn't go on the bracket view. We're using these
     * so that the user gets a "Potential Game" entry in their schedule
     * so that they have a placeholder even if the bracket structure isn't
     * set or is out of our supported options.
     */
    isPlaceholder: Boolean,
    placeholderName: String,
    placeholderNameTeam0: String,
    placeholderNameTeam1: String,
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
    },
    deletedAt: {
      type: Date,
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
    },
    changeHistory: {
      type: Array,
      default: [],
    },
    /**
     * Added to save duration of games.
     */
    gameDuration:{
      type: Number,
    },
    coachUpdateScoreReminders:[
      {
        coachId: mongoose.Schema.Types.ObjectId,
        count: {
          type: Number,
          default: 0
        }
      }
    ],
    /** Saving organization id to fetch all games of a particular organization 
     * These improve the query performance by reducing the db call to fetch all event ids then finding games
     */
    organizationid:{
      type: mongoose.Schema.Types.ObjectId,
      ref: "organization",
    },
  },
  {
    timestamps: true,
  }
);


export type ScheduleGame = InferSchemaType<typeof schedulegames>;

schedulegames.index({ courtid: -1 });
schedulegames.index({ divisionid: -1 });
schedulegames.index({ eventid: -1 });
schedulegames.index({ "teams.teamid": -1 });
schedulegames.index({ venueid: -1 });
schedulegames.index({ awayDivisionid: -1 });
schedulegames.index({ startTimestamp: 1 });

// schedulegames.path("publishedOn").set((publishedOn: any) => {
//   (this as any)._previousPublishedOn = publishedOn;
//   return publishedOn;
// });

// schedulegames.path("startTimestamp").set((startTimestamp: any) => {
//   (this as any)._previousStartTimestamp = startTimestamp;
//   return startTimestamp;
// });

// schedulegames.path("date").set((date: any) => {
//   (this as any)._previousDate = date;
//   return date;
// });

// schedulegames.path("venueid").set((venueid: any) => {
//   (this as any)._previousVenueid = venueid;
//   return venueid;
// });

// schedulegames.path("courtid").set((courtid: any) => {
//   (this as any)._previousCourtid = courtid;
//   return courtid;
// });

// schedulegames.path("updatedBy").set((updatedBy: any) => {
//   (this as any)._previousUpdatedBy = updatedBy;
//   return updatedBy;
// });

// schedulegames.path("deletedAt").set((deletedAt: any) => {
//   (this as any)._previousDeletedAt = deletedAt;
//   return deletedAt;
// });

// schedulegames.path("deletedBy").set((deletedBy: any) => {
//   (this as any)._previousDeletedBy = deletedBy;
//   return deletedBy;
// });

schedulegames.pre<mongoose.UpdateQuery<ScheduleGame>>("save", async function (next) {
  try {
    if (!this.changeHistory) {
      this.changeHistory = [];
    }
    this.changeHistory.push({
      publishedOn: this._previousPublishedOn || this.publishedOn,
      startTimestamp: this._previousStartTimestamp || this.startTimestamp,
      date: this._previousDate || this.date,
      courtid: this._previousCourtid || this.courtid,
      venueid: this._previousVenueid || this.venueid,
      updatedBy: this._previousUpdatedBy || this.updatedBy,
      deletedAt: this._previousDeletedAt || this.deletedAt,
      deletedBy: this._previousDeletedBy || this.deletedBy,
    });
    next();
  } catch (error: any) {
    next(error);
  }
});

schedulegames.pre("save", async function (next) {
  try {
    if (typeof this.isHomeExhibition !== "boolean") {
      this.isHomeExhibition = false;
    }
    if (typeof this.isAwayExhibition !== "boolean") {
      this.isAwayExhibition = false;
    }
    if (mongoose.isValidObjectId(this.gameId)) {
      const tournamentGame = await GameModel.findById(this.gameId).lean();
      if (!tournamentGame) {
        this.gameId = undefined;
      }
    }
    if (!this.isPracticeGame) {
      let event = await EventModel.findById(this.eventid).lean();
      if(!event){
        throw new Error("Event not found.")
      }
      this.organizationid = event.organizationid
      let selectedZone = event.timezone
        ? event.timezone
        : DEFAULT_TIMEZONE_OBJECT;
      let step = moment(this.endTime, ["hh:mm a"]).format("HH:mm");
      let startTime = moment(this.startTime, ["hh:mm a"]).format("HH:mm");

      const startTimeConvert =
        moment(this.date).format("YYYY-MM-DD") +
        " " +
        startTime +
        ":00 " +
        selectedZone.label.substring(1, selectedZone.label.indexOf(")"));

      const endTimeConvert =
        moment(this.date).format("YYYY-MM-DD") +
        " " +
        step +
        ":00 " +
        selectedZone.label.substring(1, selectedZone.label.indexOf(")"));

      let changedDate =
        moment(this.date).format("YYYY-MM-DD") +
        " " +
        startTime +
        ":00 " +
        selectedZone.label.substring(1, selectedZone.label.indexOf(")"));

      (this as any).timestampDate = new Date(changedDate).toISOString();
      (this as any).timeslotTimestamp = new Date(startTimeConvert).toISOString();
      (this as any).startTimestamp = this.timeslotTimestamp;
      (this as any).endTimestamp = new Date(endTimeConvert).toISOString();

      //To handle daylight saving. fetching offset for current date (on FE timezone adjustment working according to current offset) for event timezone from which game was scheduled.
      let result: any = await getTimezoneValues(
        selectedZone.value,
        momentTz.tz(new Date(), DEFAULT_TIMEZONE_OBJECT.value) as any
      );
      let label = `(GMT${result.gmtOffset})${
        selectedZone.label?.split(")")[1]
      }`;
      selectedZone.label = label;
      selectedZone.offset = result.offset;
      selectedZone.abbrev = result.abbrev;
      this.timezone = selectedZone;
      if (!this.gridTimeSlot) {
        this.gridTimeSlot = this.timeslot;
      }
      if (!this.awayDivisionid) {
        this.awayDivisionid = this.divisionid;
      }
      this.pairname = await getPairName(
        (this as any).divisionid,
        (this as any).awayDivisionid ? this.awayDivisionid?.toString() || ""
        : this.divisionid?.toString() || ""
      );
      if ((this as any).awayDivisionid.toString() !== (this as any).divisionid.toString()) {
        this.isPairUp = false;
      }
      if (this.status == "published") {
        this.publishedOn = new Date();
      }
    }
    next();
  } catch (error: any) {
    next(error);
  }
});
const ScheduleGameModel =
  mongoose.models.schedulegames ||
  mongoose.model("schedulegames", schedulegames);

export default ScheduleGameModel;


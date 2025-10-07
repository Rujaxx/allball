import mongoose, { InferSchemaType } from "mongoose";
import { addMemberToGroup } from "../../helpers/cometChat.helper"
import TeamInviteModel from "../teams/teamRole.model";

const teamEventRegSchema = new mongoose.Schema(
  {
    team: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
    },
    players: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "profile",
      },
    ],
    //saved teamrole ID, if coach not exist. maintaning record with team role
    coach: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "teamroles",
      required: false,
      set: (v: string) => (v === "" ? null : v),
    },
    abbr: {
      type: String,
      default: "",
    },
    division: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "division",
    },
    paymentOption: {
      //cash
      type: String,
      default: "",
    },
    payment: {
      type: String,
      trim: true,
      default: "",
    },
    paymentNotes: {
      type: String,
      default: "",
    },
    checkNumber: {
      type: String,
      default: "",
    },
    venmoUsername: {
      type: String,
      default: "",
    },
    registerOption: {
      type: String,
      default: "",
    },
    sendPushNotification: {
      type: Boolean,
      default: false,
    },
    termsAndCondition: {
      type: Boolean,
      default: false,
    },
    privacy: {
      type: Boolean,
      default: false,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    registrationEmailRecipients: [
      { 
        type: String,
      },
    ],
    registeredByProfileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    status: {
      type: String,
      enum: ["registered", "active", "paid"],
      default: "registered",
    },
    gender: {
      type: String,
      enum: ["Male", "Female"],
      default: "Male",
    },
    paid: {
      type: Boolean,
      default: false,
    },
    //this is reported date for payment
    paymentReportedDate: {
      type: Date,
    },
    paymentReportedDateTimezone: {
      type: Date,
    },
    // this is verify date
    paidDate: {
      type: Date,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    blockoutDates: [
      {
        type: Date,
      },
    ],
    blockoutDateTime: [
      {
        date: {
          type: Date,
        },
        startTime: {
          type: String,
        },
        endTime: {
          type: String,
        },
      },
    ],
    blockoutDateTimeTimezone: [
      {
        date: {
          type: Date,
        },
        startTime: {
          type: Date,
        },
        endTime: {
          type: Date,
        },
      },
    ],
    minimumGamePerteam: {
      type: Number,
    },
    perGameCosting: {
      type: Number,
    },
    divisionCost: {
      type: Number,
    },
    totalEventCosting: {
      type: Number,
    },
    coachNotes: {
      type: String,
      default: "",
    },
    mailingAddress: {
      street: {
        type: String,
        default: "",
      },
      city: {
        type: String,
        default: "",
      },
      state: {
        type: String,
        default: "",
      },
      zip: {
        type: String,
        default: "",
      },
    },
    mailedDate: {
      type: Date,
    },
    registeredName: { // This is the event team name that shows in the web
      type: String,
    },
    initialRegisteredName: { // This is the name that the team first registered as
      type: String,
    },
    initialDivision: { // This is the division that the team first registered as
      type: mongoose.Schema.Types.ObjectId,
      ref: "division",
    },
    PF: {
      type: Number,
    },
    PA: {
      type: Number,
    },
    PD: {
      type: Number,
    },
    overrideWinPercentageMin: {
      type: Number,
    },
    overrideWinPercentageMax: {
      type: Number,
    },
    totalDue: {
      type: String,
      default: "",
    },
    leagueOperatorNotes: {
      type: String,
      default: "",
    },
    registrationFee: {
      type: String,
      default: "",
    },
    isPlaceholder: {
      type: Boolean,
      default: false,
    },
    payerName: {
      type: String,
      default: ""
    },
    payerRole: {
      type: String,
      default: ""
    },
    payerPhone: {
      type: String,
      default: ""
    },
    paymentStatus: {
      type: String,
      default: "unpaid"
    },
    potentialGames: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: "schedulegames"
        }
      ],
      default: []
    },
    // was added in registration repo to save profileId to whom confirmation message should be sent
    sendEmailToId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
  },
  {
    timestamps: true,
  }
);

teamEventRegSchema.index({ team: -1 });
teamEventRegSchema.index({ event: -1 });
teamEventRegSchema.index({ event: 1, team: 1 });
teamEventRegSchema.index({ division: -1 });

export type EventRegistration = InferSchemaType<typeof teamEventRegSchema>;
//COMMENTED FOR USING LATER
teamEventRegSchema.pre<mongoose.UpdateQuery<EventRegistration>>("save", async function (next) {
  try {
    let teamId = this.team;
    let groupId = "league_group" + this.event.toString();
    // adding existing team members to league group
    let teamMembers = await TeamInviteModel.find({
      teamId: teamId,
      status: "Accepted",
      isDeleted: false,
    }).lean();
    if (teamMembers && teamMembers.length) {
      for (let x of teamMembers) {
        x = x.profileId;
        await addMemberToGroup({
          groupId: groupId,
          participantsArray: [x],
        } as any);
      }
    }

    next();
  } catch (error: any) {
    next(error);
  }
});

teamEventRegSchema.pre<mongoose.UpdateQuery<EventRegistration>>("deleteOne", async function (next) {
  try {
    let registerTeam = await this.model.findOne(this._conditions).lean();
    if (registerTeam) {
      //delete
    }
    next();
  } catch (error: any) {
    next(error);
  }
});

const EventRegistrationModel =
  mongoose.models.EventRegistration ||
  mongoose.model("EventRegistration", teamEventRegSchema);

export default EventRegistrationModel;
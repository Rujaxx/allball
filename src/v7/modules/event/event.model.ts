import mongoose, { InferSchemaType } from "mongoose";
import sportsData from "../../seeder/sport.seeder";
import UserOrganizationModel from "../organization/userOrganization.model";
import {
  createChatGroupForTeamDuringLeagueRegistration,
  addMemberToGroup,
  createGroup,
} from "../../helpers/cometChat.helper";

const eventSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
    },
    logo: {
      type: String,
      default: "",
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    sportId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "sport",
      default: sportsData[0]._id,
    },
    divisionsId: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "division",
      },
    ],
    venuesId: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "venue",
      },
    ],
    courtId: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "court",
      },
    ],
    teamsId: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "team",
      },
    ],
    refereesId: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "profile",
      },
    ],
    eventType: {
      type: String,
      default: "",
    },
    gameDuration: {
      type: Number,
    },
    gender: [
      {
        type: String,
      },
    ],
    format: {
      type: String,
    },
    openTo: {
      type: String,
    },
    startDateTimezone: {
      type: Date,
    },
    startDate: {
      type: Date,
    },
    endDate: {
      type: Date,
    },
    endDateTimezone: {
      type: Date,
    },
    registrationOpenDate: {
      type: Date,
    },
    registrationOpenDateTimezone: {
      type: Date,
    },
    registrationDeadline: {
      type: Date,
    },
    registrationDeadlineTimezone: {
      type: Date,
    },
    standardPrice: {
      type: Number,
    },
    additonalPricingInfo: {
      type: String,
    },
    lateRegistrationFee: {
      type: Number,
    },
    minNumberOfGamesPerTeam: {
      type: Number,
    },
    location: {
      type: {
        type: String, // Don't do `{ location: { type: String } }`
        enum: ["Point"], // 'location.type' must be 'Point'
        default: "Point",
        required: false,
      },
      coordinates: {
        type: [Number],
        index: "2dsphere",
        required: false,
        default: [33.924, 38.7336],
      },
    },
    potentialDaysOfPlay: [
      {
        day: {
          type: String,
        },
        earliestStartTime: {
          type: String,
        },
        latestStartTime: {
          type: String,
        },
      },
    ],
    blockoutsDates: [Date],
    blockoutsDatesTimezone: [Date],
    locationDesc: {
      type: String,
    },
    centralLocation: {
      type: String,
    },
    address: {
      type: String,
    },
    city: {
      type: String,
    },
    state: {
      type: String,
    },
    zip: {
      type: String,
    },
    eventShortDescription: {
      type: String,
      default: "",
    },
    eventGeneralInfo: {
      type: String,
      default: "",
    },
    skillLevel: {
      type: [String],
      enum: ["Elite", "Competitive", "Developmental", "Learning"],
    },
    participation: {
      type: {
        type: String,
      },
      boysMin: {
        type: String,
      },
      boysMax: {
        type: String,
      },
      girlsMin: {
        type: String,
      },
      girlsMax: {
        type: String,
      },
    },
    cutOffDeadline: {
      type: Date,
    },
    cutOffDeadlineTimezone: {
      type: Date,
    },
    importRules: {
      event: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "event",
        required: false,
        set: (v: string | mongoose.Schema.Types.ObjectId) => (v === "" ? null : v),
      },
      isImported: {
        type: Boolean,
      },
    },
    periods: {
      type: String,
    },
    periodLength: {
      type: Number,
      default: 18,
    },
    freeThrows: {
      type: String,
      default: "Standard",
    },
    variances: {
      type: String,
    },
    //overtime timeouts
    timeouts: {
      type: String,
    },
    fullTimeoutsPer: {
      type: Number,
      default: 2,
    },
    thirtySecTimeoutsPer: {
      type: Number,
      default: 4,
    },
    //normal timeouts
    timeoutsPerSpecific: {
      type: String,
      default: "game",
    },
    fullTimeoutsPerSpecific: {
      type: Number,
      default: 2,
    },
    thirtySecTimeoutsPerSpecific: {
      type: Number,
      default: 4,
    },
    clockStoppage: {
      type: String,
    },
    halftimeLength: {
      type: Number,
    },
    shotClock: {
      type: String,
      default: "35 seconds",
    },
    foulingOut: {
      type: Number,
    },
    variancesSec: {
      type: String,
    },
    fullCourtPress: {
      type: String,
    },
    technicalFouls: {
      type: String,
    },
    coachRules: {
      type: String,
    },
    forfeitRules: {
      type: String,
    },
    otherRules: {
      type: String,
    },
    referees: {
      type: String,
    },
    grade: {
      type: String,
    },
    statMgrs: {
      type: String,
    },
    clockMgrs: {
      type: String,
    },
    basePay: [
      {
        level: {
          type: String,
        },
        cost: {
          type: Number,
        },
      },
    ],
    refereeAdvDescription: {
      type: String,
      default: "",
    },
    birthCertificate: {
      type: Boolean,
    },
    permissionSlips: {
      type: Boolean,
    },
    gradeVerification: {
      type: Boolean,
    },
    AAUcard: {
      type: Boolean,
    },
    vaccineCards: {
      type: Boolean,
    },
    waiver: {
      type: Boolean,
    },
    typeOfWaiver: {
      type: String,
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
    status: {
      type: String,
      enum: ["active", "inactive", "registered", "not-scheduled"],
      default: "inactive",
    },
    isHiringStaff: {
      type: Boolean,
      default: false,
    },
    stats: {
      teamReg: {
        type: Number,
        default: 0,
      },
      teamsPaid: {
        type: Number,
        default: 0,
      },
      referees: {
        type: Number,
        default: 0,
      },
      courts: {
        type: Number,
        default: 0,
      },
    },
    eventMarketingStartDate: {
      type: Date,
    },
    eventMarketingStartDateTimezone: {
      type: Date,
    },
    eventLateFeeRegistrationDeadline: {
      type: Date,
    },
    eventLateFeeRegistrationDeadlineTimezone: {
      type: Date,
    },
    advertiseRefStartDate: {
      type: Date,
    },
    advertiseRefStartDateTimezone: {
      type: Date,
    },
    advertiseRefEndDate: {
      type: Date,
    },
    advertiseRefEndDateTimezone: {
      type: Date,
    },
    isHiringEventStaff: {
      type: Boolean,
      default: false,
    },
    eventStaffBasePay: {
      //for event staff
      type: Number,
    },
    hideEventStaffBasePay: {
      //for event staff
      type: Boolean,
    },
    hideBasePay: {
      // for referee adv
      type: Boolean,
    },
    advertiseEventStaffStartDate: {
      type: Date,
    },
    advertiseEventStaffStartDateTimezone: {
      type: Date,
    },
    advertiseEventStaffEndDate: {
      type: Date,
    },
    advertiseEventStaffEndDateTimezone: {
      type: Date,
    },
    eventStaffAdvDescription: {
      type: String,
      default: "",
    },
    paidByOther: {
      type: Boolean,
      default: false,
    },
    cash: {
      type: Boolean,
      default: false,
    },
    check: {
      type: Boolean,
      default: false,
    },
    checkMailingAddress: {
      type: String,
      default: ""
    },
    venmo: {
      type: Boolean,
      default: false,
    },
    venmoName: {
      type: String,
      default: ""
    },
    venmoPhone: {
      type: String,
      default: ""
    },
    squareCash: {
      type: Boolean,
      default: false,
    },
    elle: {
      type: Boolean,
      default: false,
    },
    applePay: {
      type: Boolean,
      default: false,
    },
    googlePay: {
      type: Boolean,
      default: false,
    },
    cc: {
      // credit card
      type: Boolean,
      default: false,
    },
    ach: {
      type: Boolean,
      default: false,
    },
    operatorPaysProcessingFees: {
      type: Boolean,
      default: false
    },
    achOperatorPaysProcessingFees: {
      type: Boolean,
      default: false
    },
    stripeId: {
      type: String
    },
    organizationid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "organization",
    },
    eventRedirectionUrl: {
      type: String,
      default: "",
    },
    spectatorFee: {
      type: String,
      default: "",
    },
    contactUsName: {
      type: String,
      default: "",
    },
    contactUsEmail: {
      type: String,
      default: "",
    },
    contactUsPhone: {
      type: String,
      default: "",
    },
    timezone: {
      type: Object,
    },
    eventPerGameCosting: [
      {
        minimumGames: {
          type: Number,
        },
        cost: {
          type: Number,
        },
      },
    ],
    requirement: [
      {
        role: { type: String },
        requiredWhen: {
          type: String,
          default: "",
        },
        requirementSetupId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "requirementSetup",
        },
        clubCode: { type: String, default: "" },
      },
    ],
    paymentInstruction: {
      type: String,
      default: "",
    },
    gradeSchoolYear: {
      type: String,
      default: "",
    },
    participationRules: {
      type: String,
      default: "",
    },
    spectatorRules: {
      type: String,
      default: "",
    },
    registrationReceiptEmail: {
      type: String,
      default: "",
    },
    minimumNumberPlayersToRegister: {
      type: Number,
      default: 0,
    },
    inviteCode: {
      type: String,
      default: "",
    },
    exposeRegisterTeams: {
      type: Date,
    },
    exposeRegisterTeamsSelection: {
      type: Number,
    },
    allowBlockoutDates: {
      type: Boolean,
      default: true,
    },
    allowPlayerProfilePictures: {
      type: Boolean,
      default: true,
    },
    isAllLeagues: {
      type: Boolean,
      default: true,
    },
    creditCardPaymentLink: {
      type: String,
      default: "",
    },
    teamFoulsReset: {
      type: String,
      default: "",
    },
    freeThrowsDetails: {
      type: String,
      default: "",
    },
    landingPageContent: {
      type: String,
      default: "",
    },
    teamsAllowToEnterDaysTheyCantPlay: {
      type: Boolean,
      default: false,
    },
    numberOfDaysTeamAllowRequestOff: {
      type: String,
      default: "",
    },
    /*
     * As per new requirement to make stat score setting dynamic to send notification,
     * and consider it as final score.All mentioned keys and value are defined in
     * const file in config folder as name SCORE_APP_SETTING
     */
    scoreSetting: {
      type: Number,
      default: 1,
    },
    relatedPartner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "partner",
    },
    relatedEvent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
    },
    standings: {
      type: String,
      enum: ["includeWinCount", "excludeWinCount"],
      default: "includeWinCount"
    },
    //key added to save bucket 2 related api for offline
    eventOfflineUrl:{
      type: String,
      default: ""
    }
  },
  {
    timestamps: true,
  }
);

eventSchema.pre("save", async function (next) {
  try {
    if (!this.isDeleted) {
      const name = this.name + " Bulletin";
      const groupId = "league_group" + this._id;
      const organizationId = this.organizationid;

      // create groups
      await createGroup({
        guid: groupId,
        name: name,
        organizationId: [organizationId, this._id],
      });

      // await addMemberToGroup({
      //   groupId: groupId,
      //   participantsArray: [this.createdBy],
      // });

      await createChatGroupForTeamDuringLeagueRegistration({
        eventId: this._id.toString(),
        groupId: groupId,
      });

      //users in organization
      let usersInOrganisation = await UserOrganizationModel.find({
        organizationid: organizationId,
      })
        .lean()
        .select("userid")
        .populate("userid");
      let arr = [];
      if (usersInOrganisation && usersInOrganisation.length > 0) {
        for (let x of usersInOrganisation) {
          if (x.userid?.defaultProfileId) {
            arr.push(x.userid.defaultProfileId);
          }
        }
        await addMemberToGroup({
          groupId: groupId,
          participantsArray: arr,
        } as any);
      }
    }
    next();
  } catch (error: any) {
    next(error);
  }
});

const event = mongoose.models.event || mongoose.model("event", eventSchema);
export default event;

export type Event = InferSchemaType<typeof event>;


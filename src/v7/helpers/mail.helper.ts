import mongoose, { ObjectId } from "mongoose";
import { sendMailGmail } from "../utils/mail.util";
import ejs from "ejs";
import { APP_NAME } from "../config/app.config";
import logger from "../utils/winston.util";
import path from "path";
import TeamRoleModel from "../modules/teams/teamRole.model"
import DivisionModel from "../modules/division/division.model"
import EventRegistrationModel from "../modules/eventRegistration/eventRegistration.model";
import EventModel from "../modules/event/event.model"

export const welcomeEmail = async (params: { email: string, name: string}) => {
  try {
    const templateStr = await ejs.renderFile(
      path.join(
        __dirname,
        "..",
        "views",
        "email-templates",
        "welcome-email.ejs"
      ),
      {
        username: params.name,
        appname: APP_NAME,
      }
    );
    return sendMailGmail(params.email, "Welcome to All Ball! ", templateStr);
  } catch (error) {
    logger.error("Internal server error in Welcome Email function");
    return false;
  }
};

export const invitationEmail = async (params: {email: string}) => {
  try {
    const templateStr = await ejs.renderFile(
      path.join(
        __dirname,
        "..",
        "views",
        "email-templates",
        "invitation-email.ejs"
      ),
      {
        appname: APP_NAME,
      }
    );

    return sendMailGmail(params.email, "Invtitaion Email", templateStr);
  } catch (error) {
    logger.error("Internal server error in Welcome Email function");
    return false;
  }
};

export const memberInvitationEmail = async (params: { team: string, email: string}) => {
  try {
    const templateStr = await ejs.renderFile(
      path.join(
        __dirname,
        "..",
        "views",
        "email-templates",
        "invite-members.ejs"
      ),
      {
        appname: APP_NAME,
        teamName: params.team,
      }
    );

    return sendMailGmail(params.email, "Invtitaion Email", templateStr);
  } catch (error) {
    logger.error("Internal server error in Welcome Email function");
    return false;
  }
};

interface RegistrationPrams {
  email: string,
  registerationReceiptEmail: string,
  eventName: string,
  eventId: string,
  eventRegistrationId: string,
  teamName: string,
  minimumGamePerteam: number,
  paymentInstruction: string,
  createdDate: Date,
  otherRecipients?: string[],
  teamLeadersEmails?: string[],
  eventVenmoName?: string,
  eventVenmoPhone?: string,
  eventMailingAddress?: string
}


export const eventRegistrationMail = async (params: RegistrationPrams) => {
  try {
    const eventData = await EventModel.aggregate([
      { $match: {
        _id: new mongoose.Types.ObjectId(params.eventId)
      }},
      { $lookup: {
        from: "requirementsetups",
        localField: "requirement.requirementSetupId",
        foreignField: "_id",
        as: "requirementTypes"
      }}
    ])
    const event = eventData[0]
    const eventRequirements = event.requirementTypes || []
    const teamRolePipeline = [
      {
        $lookup: {
          from: "requirements",
          let: { playerProfileId: "$profileId", playerTeamRoleId: "$_id" },
          as: "requirements",
          pipeline: [
            { $match: {
                $expr: {
                    $or: [
                        { $in: ["$teamRoleId", ["$$playerTeamRoleId"]] },
                        { $in: ["$profileId", ["$$playerProfileId"]] },
                    ]
                }
            }},
            { $lookup: {
              from: "requirementsetups",
              localField: "requirementTypeId",
              foreignField: "_id",
              as: "requirementType"
            }},
            { $unwind: "$requirementType"}
          ]
        }
      },
      {
        $lookup: {
          from: "profiles",
          localField: "profileId",
          foreignField: "_id",
          as: "profile",
          pipeline: [
            {
              $lookup: {
                from: "users",
                localField: "accountId",
                foreignField: "_id",
                as: "accountData"
              }
            },
            {
              $unwind: {
                path: "$accountData",
                preserveNullAndEmptyArrays: true,
              }
            }
          ]
        }
      },
      {
        $unwind: {
          path: "$profile",
          preserveNullAndEmptyArrays: true,
        }
      }
    ]
    const eventRegistrations = await EventRegistrationModel.aggregate([
      {
        $match:
          {
            _id: new mongoose.Types.ObjectId(params.eventRegistrationId)
          }
      },
      {
        $lookup:
          {
            from: "teamroles",
            localField: "players",
            foreignField: "_id",
            as: "playerProfiles",
            pipeline: teamRolePipeline
          }
      }
    ])
    const eventRegistration = eventRegistrations[0]
    const coachData = await TeamRoleModel.aggregate([
      {
        $match: {
          teamId: new mongoose.Types.ObjectId(eventRegistration.team),
          role: "coach",
          isDeleted: false,
        },
      },
      ...teamRolePipeline
    ])

    if (eventRegistrations.length === 0) {
      return
    }

    let division = await DivisionModel.findOne({
      _id: eventRegistration.division,
    });
    let teamDatePaid = eventRegistration.paymentReportedDateTimezone;
    params.eventName = params.eventName.replace(/\s+\./g, "");
    const checkmark = '<span style="color: green; font-weight: 600;">&#10003;</span>';
    const redExclamation = '<span style="color: red; font-weight: 600;">!</span>';
    const templateStr = await ejs.renderFile(
      path.join(
        __dirname,
        "..",
        "views",
        "email-templates",
        "event-registration-email.ejs"
      ),
      {        
        eventName: params?.eventName || "",
        teamName: params?.teamName || "",
        players: eventRegistration?.playerProfiles?.map((player: any) => {
          const requirements = eventRequirements.map((eventRequirement: any) => {
            const playerRequirement = player?.requirements?.find(
              (r: any) => r?.requirementTypeId?.toString() === eventRequirement._id.toString())
              if (playerRequirement && playerRequirement.status !== "required") {
              return `${eventRequirement.name}: ${checkmark}`
            } else {
              return `${eventRequirement.name}: ${redExclamation}`
            }
          }).join("<br>")
          return {
            name: player?.profile?.name ? player.profile.name : player.name,
            contact: {
              phone: player?.profile?.accountData?.phone || player?.mobileNumber,
              email: player?.profile?.email
            },
            requirements
          }
        }),
        coaches: coachData.map((coach: any) => {
          const requirements = eventRequirements.map((eventRequirement: any) => {
            const playerRequirement = coach?.requirements?.find(
              (r: any) => r?.requirementTypeId?.toString() === eventRequirement._id.toString())
              if (playerRequirement && playerRequirement.status !== "required") {
              return `${eventRequirement.name}: ${checkmark}`
            } else {
              return `${eventRequirement.name}: ${redExclamation}`
            }
          }).join("<br>")
          return {
            name: coach?.profile?.name ? coach.profile.name : coach.name,
            contact: {
              phone: coach?.profile?.accountData?.phone || coach?.mobileNumber,
              email: coach?.profile?.email
            },
            requirements
          }
        }),
        dateRegistered: params?.createdDate || " ",
        datePaid: teamDatePaid ? teamDatePaid : "",
        paymentMethod: eventRegistration.paymentOption || "",
        paymentNotes: eventRegistration?.paymentNotes || "",
        totalPaid: eventRegistration?.totalEventCosting || "",
        minimumGamePerteam: params.minimumGamePerteam,
        paymentInstruction: params?.paymentInstruction || "",
        divisionName: division?.divisionName ? division?.divisionName : "",
        coachNotes: eventRegistration?.coachNotes || "",
        venmoName: params.eventVenmoName,
        venmoPhone: params.eventVenmoPhone,
        eventMailingAddress: params.eventMailingAddress
      }
    );
    return sendMailGmail(
      params.email,
      `Thank you for registering ${params.teamName} to participate in the ${params.eventName}`,
      templateStr,
      [params.registerationReceiptEmail],
      params.otherRecipients
    );

  } catch (error) {
    logger.error("Internal server error in Event Registration function");
    return false;
  }

}
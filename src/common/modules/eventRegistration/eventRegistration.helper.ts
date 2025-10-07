import mongoose,{isValidObjectId} from "mongoose";
import fs from "fs"
import ejs from "ejs"
import path from "path"

import { makeLookupUnwind } from "../../helpers/mongo-utils";
import {
  removeUndefinedValues,
} from "../../helpers/removeUndefinedValues.helper";

import EventRegistration from "../../../v7/modules/eventRegistration/eventRegistration.model";


import { sendMailGmail } from "../../../v7/utils/mail.util";
import logger from "../../../../app-config/utills/winston.util";

const verificationTemplate = path.join(
  __dirname,
  "../../../v7/views/email-templates/payment-verification.ejs"
);

const failedPaymentTemplate = path.join(
  __dirname,
  "../../../v7/views/email-templates/payment-failed.ejs"
);


/**
 * @return {Promise<EventRegistration[]>}
 */
export function getEventRegistrations(eventId: string, divisionId: string) {
  const pipeline = [
    {
      $match: makeFilter(eventId, divisionId),
    },
    ...makeLookupUnwind("teams", "team", "_id", "teamDetail"),
  ];
  return EventRegistration.aggregate(pipeline).exec();
}

/**
 * @return {Promise<ObjectId[]>}
 */
async function getRegisteredTeamIds(eventId: string, divisionId: string) {
  return (
    await EventRegistration.find(makeFilter(eventId, divisionId)).select("team")
  ).map((x) => x.team);
}

function makeFilter(eventIdStr: string, divisionIdStr: string) {
  const eventId = new mongoose.Types.ObjectId(eventIdStr);
  const divisionId = isValidObjectId(divisionIdStr)
    ? new mongoose.Types.ObjectId(divisionIdStr)
    : undefined;
  return removeUndefinedValues({
    event: eventId,
    division: divisionId,
    isDeleted: { $ne: true },
  });
}

const getRegistrationDetailsForMail = async (eventRegistrationId:mongoose.Types.ObjectId) => {
    const aggregationData = await EventRegistration.aggregate([
      {
        $match: {
          _id: new mongoose.Types.ObjectId(eventRegistrationId),
        },
      },
      {
        $lookup: {
          from: "teams", // Replace with the actual name of the "teams" collection
          localField: "team",
          foreignField: "_id",
          as: "teamData",
        },
      },
      {
        $unwind: {
          path: "$teamData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "team",
          foreignField: "teamId",
          as: "coaches",
          pipeline: [
            {
              $match: {
                status: "Accepted",
                $or: [
                  {
                    role: "coach",
                  },
                  {
                    role: "assistantCoach",
                  },
                ],
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "coaches.profileId",
          foreignField: "_id",
          as: "coachArr",
        },
      },
      {
        $addFields: {
          coach: { $arrayElemAt: ["$coachArr", 0] },
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "team",
          foreignField: "teamId",
          as: "playerData",
          pipeline: [
            {
              $match: {
                status: "Accepted",
                role: "player",
              },
            },
            {
              $lookup: {
                from: "profiles", // Replace with the actual name of the "profiles" collection
                localField: "profileId",
                foreignField: "_id",
                as: "playerProfiles",
              },
            },
            {
              $unwind: {
                path: "$playerProfiles",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                name: {
                  $concat: [
                    "$playerProfiles.firstName",
                    " ",
                    "$playerProfiles.lastName",
                  ],
                },
                email: "$playerProfiles.email",
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "events",
          localField: "event",
          foreignField: "_id",
          as: "event",
        },
      },
      {
        $unwind: "$event",
      },
      {
        $addFields: {
          eventName: "$event.name",
          teamName: "$teamData.name",
        },
      },
      {
        $project: {
          paymentOption: 1,
          payment: 1,
          paymentNotes: 1,
          paymentReportedDate: 1,
          totalEventCosting: 1,
          createdAt: 1,
          eventName: 1,
          playerData: 1,
          teamName: 1,
          createdBy: 1,
          registrationEmailRecipients: 1,
          venmoUsername: 1,
          checkNumber: 1,
          initialRegisteredName: {
            $ifNull: ["$initialRegisteredName","$registeredName"]
          },
        },
      },
    ]);
    const result = aggregationData[0];
    const registeredPlayers = result?.playerData.map((player:any) => player.name);

    const primaryRecipient = (result?.registrationEmailRecipients || [])[0];
    const recipients = (result?.registrationEmailRecipients || []).filter(
      (r:any) => r !== primaryRecipient
    );

    return {
      registeredPlayers,
      primaryRecipient,
      recipients,
      result,
    };
};

export const sendPaymentVerificationEmail = async (eventRegistrationId:mongoose.Types.ObjectId) => {
  try {
    const { registeredPlayers, primaryRecipient, recipients, result } = await getRegistrationDetailsForMail(eventRegistrationId);
    if(!primaryRecipient){
      logger.info(`No recipient email added.EventRegistrationId:${eventRegistrationId}`)
      return;
    }
    const template = fs.readFileSync(verificationTemplate, "utf-8");
    const data = {
      eventName: result?.eventName,
      dateRegistered: new Date(result?.createdAt).toDateString(),
      datePaid: new Date().toDateString(),
      paymentNotes: result?.paymentNotes,
      totalPaid: result?.payment || result.totalEventCosting,
      registeredPlayers: registeredPlayers?.join(", "),
      teamName: result?.teamName,
      methodType: result?.paymentOption,
      checkNumber: result?.checkNumber || "",
      venmoName: result?.venmoUsername || "",
      cardType: result?.cardType || "",
      cardLast4: result?.cardLast4 || "",
      bankName: result?.bankName || "",
      accountLast4: result?.accountLast4 || "",
      registeredAs: result?.initialRegisteredName || result?.teamName || "",
    };
    const renderedTemplate = ejs.render(template, data);

    await sendMailGmail(
      primaryRecipient,
      "Payment Verification email",
      renderedTemplate,
      [],
      recipients
    );
  } catch (error) {
    logger.error("eventRegistration.helper.sendPaymentVerificationEmail:",{error})
  }
};

export const failedPaymentMail = async (eventRegistrationId:mongoose.Types.ObjectId) => {
  try {
    const { registeredPlayers, primaryRecipient, recipients, result } = await getRegistrationDetailsForMail(eventRegistrationId)
    if(!primaryRecipient){
      logger.info(`No recipient email added.EventRegistrationId:${eventRegistrationId}`)
      return;
    }
    const template = fs.readFileSync(failedPaymentTemplate, "utf-8");
    const data = {
      eventName: result?.eventName,
      dateRegistered: new Date(result?.createdAt).toDateString(),
      datePaid: new Date().toDateString(),
      paymentNotes: result?.paymentNotes,
      totalPaid: result?.payment || "",
      registeredPlayers: registeredPlayers?.join(", "),
      teamName: result?.teamName,
      registrationLink: `${process.env.REGISTRATION_URL}/registerTeams/payment?eventregistration=${result?._id}`,
    };
    const renderedTemplate = ejs.render(template, data);
    await sendMailGmail(
      primaryRecipient,
      "Payment Failure email",
      renderedTemplate,
      [],
      recipients
    );
  } catch (error) {
    logger.error("eventRegistration.helper.failedPaymentMail:",{error})
  }
};

module.exports = {
  getEventRegistrations,
  getRegisteredTeamIds,
  failedPaymentMail,
  sendPaymentVerificationEmail,
};
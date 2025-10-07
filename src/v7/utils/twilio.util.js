const {
  TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN,
  TWILIO_VERIFICATION_SERVICE_SID,
  MESSANGING_SERVICE_SID,
  MESSANGING_PHONE,
} = require("../config/twilio.config");

const logger = require("../utils/winston.util").default;
const TwillioModel = require("../modules/twillioLogs/twillioLog.model");
const accountSid = TWILIO_ACCOUNT_SID;
const authToken = TWILIO_AUTH_TOKEN;
const serviceSid = TWILIO_VERIFICATION_SERVICE_SID;

const twilioClient =
  accountSid && authToken ? require("twilio")(accountSid, authToken) : null;

exports.verifyPhone = async (phone, disc, endPoint) => {
  try {
    if (process.env.NODE_ENV !== "production" || !twilioClient) {
      return { status: true };
    }
    let result = await twilioClient.verify.v2
      .services(serviceSid)
      .verifications.create({ to: phone, channel: "sms" });
    let obj = {
      //saving twillio logs in database.
      phoneNumber: phone,
      sid: result.sid,
      serviceSid: result.serviceSid,
      accountSid: result.accountSid,
      disc: disc,
      endPoint: endPoint,
    };
    await TwillioModel.create(obj);
    return result;
  } catch (error) {
    logger.error(error.message || "otp not sent");
    return error;
  }
};

exports.confirmPhone = async (phone, otp) => {
  try {
    if (process.env.NODE_ENV !== "production" || !twilioClient) {
      return { status: "approved" };
    }
    return await twilioClient.verify.v2
      .services(serviceSid)
      .verificationChecks.create({ to: phone, code: otp });
  } catch (error) {
    logger.error(error.message || "incorrect otp");
    return error;
  }
};

exports.sendSms = async (phone, body, disc, endPoint) => {
  try {
    if (!twilioClient) {
      return null;
    }
    if (
      process.env.NODE_ENV == "production" ||
      ["+13072517522", "+18013105911", "+13078876213"].includes(phone)
    ) {
      let obj1 = {
        body: body,
        from: MESSANGING_PHONE,
        messagingServiceSid: MESSANGING_SERVICE_SID,
        to: phone,
      };
      let result = await twilioClient.messages.create(obj1);

      let obj = {
        //saving twillio logs in database.
        phoneNumber: phone,
        sid: result.sid,
        serviceSid: result.serviceSid,
        accountSid: result.accountSid,
        disc: disc,
        endPoint: endPoint,
        body: body,
      };
      await TwillioModel.create(obj);
      return result;
    }
  } catch (error) {
    logger.error(error.message || "sms not sent");
    return error;
  }
};

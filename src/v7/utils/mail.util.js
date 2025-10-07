const nodemailer = require("nodemailer");
const {
  MAIL_HOST,
  MAIL_USERNAME,
  MAIL_PASSWORD,
  MAIL_SECURE,
  MAIL_PORT,
  MAIL_FROM_ADDRESS,
} = require("../config/mail.config");
const logger = require("../utils/winston.util").default;

// create reusable transporter object using the default SMTP transport
const transporter = nodemailer.createTransport({
  name: MAIL_HOST,
  host: MAIL_HOST,
  port: MAIL_PORT,
  secure: MAIL_SECURE, // true for 465, false for other ports
  auth: {
    user: MAIL_USERNAME,
    pass: MAIL_PASSWORD,
  },
});

// This transporter is configured to work with the "noreply@teamallball.com" gmail user
const gmailTransporter = nodemailer.createTransport({
  service: "Gmail",
  host: "smtp.gmail.com",
  port: 465,
  secure: true,
  auth: {
    user: process.env.GMAIL_USERNAME,
    pass: process.env.GMAIL_PASSWORD,
  },
});

const sendMail = async (
  to,
  subject,
  html,
  bcc = [],
  cc = [],
  attachments = []
) => {
  try {
    // send mail with defined transport object
    const info = await transporter.sendMail({
      from: MAIL_FROM_ADDRESS,
      to,
      cc,
      bcc,
      subject,
      html,
      attachments,
    });

    return !!info.messageId;
  } catch (error) {
    logger.error(`Error in sendmail function | ErrorCode: 500`);
    return false;
  }
};

/**
 * Sends an email using the Gmail API.
 *
 * @async
 * @param {string} to - The recipient's email address.
 * @param {string} subject - The email subject.
 * @param {string} html - The HTML content of the email body.
 * @param {string[]} bcc - An array of email addresses to be added to the Bcc field (optional).
 * @param {string[]} cc - An array of email addresses to be added to the Cc field (optional).
 * @param {Object[]} attachments - An array of attachment objects. Each object should have the following properties:
 *   - filename: The filename of the attachment.
 *   - content: The content of the attachment as a base64 encoded string.
 *   - reference link : https://nodemailer.com/message/attachments/
 * @returns {Promise<void>} - A Promise that resolves when the email has been sent successfully.
 * @throws {Error} - If an error occurs during the email sending process.
 */
const sendMailGmail = async (
  to,
  subject,
  html,
  bcc = [],
  cc = [],
  attachments = []
) => {
  try {
    const info = await gmailTransporter.sendMail({
      from: MAIL_FROM_ADDRESS, // With Gmail, this will be reset to the email of the user account (noreply@teamallball.com)
      to,
      cc,
      bcc,
      subject,
      html,
      attachments,
    });

    return !!info.messageId;
  } catch (error) {
    logger.error(`Error in mail.util.sendGmail function`, { error });
    return false;
  }
};
module.exports = {
  sendMail,
  sendMailGmail,
};

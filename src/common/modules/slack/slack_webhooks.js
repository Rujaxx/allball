const { IncomingWebhook } = require("@slack/webhook");

const logger = require("../../../v7/utils/winston.util").default;

const alertsUrl = process.env.SLACK_WEBHOOK_URL_ALERTS;
const alertsWebhook = alertsUrl ? new IncomingWebhook(alertsUrl) : undefined;

const ourUrl = process.env.DYNAMIC_LINK_URL;

exports.slackPostAlert = (endpoint, user, uiVersion, level, msg, data) => {
  (async () => {
    try {
      await postAlertAsync(endpoint, user, uiVersion, level, msg, data);
    } catch (err) {
      logger.error("[Slack] Failed to send alert to Slack!", {
        endpoint,
        user,
        uiVersion,
        level,
        msg,
        data,
      });
    }
  })();
};

const postAlertAsync = async (endpoint, user, uiVersion, level, msg, data) => {
  const meta = { endpoint, user, uiVersion, level, msg, data };
  if (!alertsWebhook) {
    logger.info("[Slack] Skipping alert", meta);
    return;
  }

  logger.info("[Slack] Sending alert", meta);

  let levelStr = level === "warn" ? `[Warning]` : `[Error]`;
  let fullMsg = `${levelStr} ${msg}`;
  let msgMd = [`*${levelStr} ${escapeMd(msg)}*`];
  msgMd.push(`User: ${user.phone || user.email} / ${user.id}`);
  if (ourUrl) {
    msgMd.push(`Backend: ${escapeMd(ourUrl)}`);
  }
  if (endpoint) {
    msgMd.push(`Endpoint: \`${escapeMd(endpoint)}\``);
  }
  if (uiVersion) {
    msgMd.push(`UI version: ${escapeMd(uiVersion)}`);
  }
  if (data) {
    msgMd.push(`Extra info: ${escapeMd(JSON.stringify(data, undefined, 4))}`);
  }

  let blocks = [mrkdwnSection(msgMd.join("\n"))];
  let body = {
    blocks: blocks,
    text: fullMsg,
  };

  await alertsWebhook.send(body);
};

function mrkdwnSection(mrkdwnText) {
  return {
    type: "section",
    text: {
      type: "mrkdwn",
      text: mrkdwnText,
    },
  };
}

/**
 * https://api.slack.com/reference/surfaces/formatting#escaping
 *
 * They only support de-escaping <,>, &.  This means that if we have something
 * with an asterisk or an underscore, then the mrkdwn will get screwed up.
 * Nothing we can do about that.
 */
function escapeMd(str) {
  return (str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

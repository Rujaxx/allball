const { slackPostAlert } = require("../slack/slack_webhooks");

function sendAlertToSlack(level, msg, req = undefined, data = undefined) {
  const endpoint = getEndpointFromRequest(req);
  const filteredUser = getFilteredUserFromRequest(req);

  slackPostAlert(endpoint, filteredUser, "", level, msg, data);
}

/**
 * @param req
 * @return {{role, phone, id, email}} The details of the user from the given
 * request, suitably filtered for logging / alerting.
 */
function getFilteredUserFromRequest(req) {
  if (!req) {
    return {};
  }

  const user = req.user;
  return {
    id: user.id,
    role: user.role,
    email: user.email,
    phone: user.phone,
  };
}

function getEndpointFromRequest(req) {
  return req ? getEndpointFromURL(req.originalUrl) : undefined;
}

function getEndpointFromURL(url) {
  const bits = url.split("/");
  return bits.length > 2 ? bits.slice(0, bits.length - 2).join("/") : url;
}

module.exports = {
  getEndpointFromRequest,
  getFilteredUserFromRequest,
  sendAlertToSlack,
};

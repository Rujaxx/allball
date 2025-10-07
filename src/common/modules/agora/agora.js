const axios = require("axios");
const crypto = require("crypto");
const { RtcTokenBuilder, RtcRole } = require("agora-access-token");

const logger = require("../../../../app-config/utills/winston.util");

const agoraEndpoint = "https://api.agora.io/v1/apps";
const s3Endpoint = "https://ballerapp.s3.us-east-2.amazonaws.com";

class AgoraException extends Error {
  constructor(message) {
    super(message);
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }
}

class AgoraRecordingInProgressException extends Error {
  constructor(message) {
    super(message);
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }
}

const axiosConfig = {
  headers: {
    Authorization: `Basic ${process.env.AGORA_ACCESS_TOKEN}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  },
};

/**
 * Generate an Agora token for the given app and channel.
 *
 * @param {string} appId
 * @param {string} appCertificate
 * @param {string} channelName
 * @param {"publisher"|"subscriber"} [role] Defaults to "publisher", matching
 * previous behavior.
 * @param {string|number} uid
 * @return {string}
 */
function agoraGenerateToken({
  appId,
  appCertificate,
  channelName,
  role = "publisher",
  uid,
}) {
  const expirationTimeInSeconds = 36000; // 10 hour
  const currentTimestamp = Math.floor(Date.now() / 1000);
  const privilegeExpiredTs = currentTimestamp + expirationTimeInSeconds;
  return RtcTokenBuilder.buildTokenWithUid(
    appId,
    appCertificate,
    channelName,
    typeof uid === "number" ? uid : parseInt(uid),
    role === "publisher" ? RtcRole.PUBLISHER : RtcRole.SUBSCRIBER,
    privilegeExpiredTs
  );
}

/**
 * Acquire a recording resource from Agora.
 * This is the first step in starting a recording.
 *
 * @param {string} appId
 * @param {object} params
 * @return {Promise<string>} The resourceId.
 * @throws {AgoraException}
 */
async function agoraAcquireRecording({ appId, params }) {
  const url = `${agoraEndpoint}/${appId}/cloud_recording/acquire`;
  try {
    const resp = await axios.post(url, params, axiosConfig);
    const resourceId = resp.data.resourceId;
    if (!resourceId) {
      throw new AgoraException("No resourceId in Agora acquire response");
    }
    return resourceId;
  } catch (err) {
    logger.error("Agora error", { url, error: err.toJSON() });
    throw new AgoraException(err.message);
  }
}

/**
 * Start a recording on Agora.
 *
 * @param {string} appId
 * @param {string} resourceId From agoraAcquireRecording response.
 * @param {object} params
 * @return {Promise<string>}
 * @throws {AgoraRecordingInProgressException} If the recording is already in
 * progress. To recover from this you need to look in the database to find the
 * sid, because we don't have it from Agora.
 * @throws {AgoraException}
 */
async function agoraStartRecording({ appId, resourceId, params }) {
  const url = `${agoraEndpoint}/${appId}/cloud_recording/resourceid/${resourceId}/mode/mix/start`;
  let resp;
  try {
    resp = await axios.post(url, params, {
      ...axiosConfig,
      validateStatus: (status) => status === 200 || status === 400,
    });
  } catch (err) {
    logger.error("Agora error", { url, error: err.toJSON() });
    throw new AgoraException(err.message);
  }
  if (resp.status === 200) {
    const sid = resp.data.sid;
    if (!sid) {
      throw new AgoraException("No sid in Agora startRecording response");
    }
    logger.info("agoraStartRecording: started recording", {
      resourceId,
      sid,
    });
    return sid;
  } else if (resp.data.code === 53) {
    // The recording is already in progress.  This can happen if the
    // frontend starts a recording for a game but doesn't know that it
    // already had one (e.g. it crashed or was killed).
    // The error response includes a sid field, but it was blank in my
    // testing.  Return it if there is one, otherwise throw a specific
    // exception because the recovery for this requires looking in our
    // database to see if we have the sid.
    const sid = resp.data.sid;
    if (sid) {
      logger.info(
        "agoraStartRecording: recording already in progress; recovered sid",
        {
          resourceId,
          sid,
        }
      );
      return sid;
    }
    throw new AgoraRecordingInProgressException();
  } else {
    throw new AgoraException(
      `Agora request failed with 400 code ${resp.data.code || "(missing)"}`
    );
  }
}

/**
 * Stop a recording on Agora.
 *
 * @param {string} appId
 * @param {string} resourceId From agoraAcquireRecording response.
 * @param {string} sidId From agoraStartRecording response.
 * @param {object} params
 * @return {Promise<object>}
 * @throws {AgoraException}
 */
async function agoraStopRecording({ appId, resourceId, sidId, params }) {
  const url = `https://api.agora.io/v1/apps/${appId}/cloud_recording/resourceid/${resourceId}/sid/${sidId}/mode/mix/stop`;
  try {
    const resp = await axios.post(url, params, axiosConfig);
    return resp.data;
  } catch (err) {
    logger.error("Agora error", { url, error: err.toJSON() });
    throw new AgoraException(err.message);
  }
}

/**
 * Query a recording on Agora.
 *
 * @param {string} appId
 * @param {string} resourceId From agoraAcquireRecording response.
 * @param {string} sid From agoraStartRecording response.
 * @return {Promise<object|null>} Returns the data from Agora if the recording
 * is present, or null if the recording is not found (404 from Agora).
 * @throws {AgoraException} Non-404 errors from Agora.
 * @see https://docs.agora.io/en/cloud-recording/reference/rest-api/query
 */
async function agoraQueryRecording({ appId, resourceId, sid }) {
  const url = `${agoraEndpoint}/${appId}/cloud_recording/resourceid/${resourceId}/sid/${sid}/mode/mix/query`;

  try {
    const resp = await axios.get(url, axiosConfig);
    return resp.data;
  } catch (err) {
    if (axios.isAxiosError(err) && err.status === 404) {
      return null;
    }
    logger.error("Agora error", { url, error: err.toJSON() });
    throw new AgoraException(err.message);
  }
}

/**
 * Make a URL for where the recording will be placed on S3 by Agora.
 *
 * @param {string} sid From agoraStartRecording response.
 * @param {string} channelName
 * @return {string}
 */
function agoraMakeRecordingUrlForChannel({ sid, channelName }) {
  return `${s3Endpoint}/livestream/${sid}_${channelName}_0.mp4`;
}

/**
 * Make a URL for where the recording will be placed on S3 by Agora, given
 * the filename that we get from the stopRecording (non-async) response.
 *
 * @param {string} filename From agoraStopRecording response.
 * @return {string}
 */
function agoraMakeRecordingUrlForFilename(filename) {
  return `${s3Endpoint}/${filename}`;
}

/**
 * Verify Agora's webhook signature. We use the V2 of this, which is
 * HMAC/SHA256 across the body of the payload, hex encoded.
 *
 * @see https://docs.agora.io/en/cloud-recording/reference/rest-api/rest-api-overview#signature-verification
 * @param {object} body
 * @param {object} headers
 * @return {boolean}
 */
function agoraIsWebhookSignatureValid(body, headers) {
  const secret = process.env.AGORA_SECRET_KEY;
  const agoraSignatureV2 = headers["agora-signature-v2"];
  const requestPayload = JSON.stringify(body);
  const hmacSha256 = crypto
    .createHmac("sha256", secret)
    .update(requestPayload)
    .digest("hex");
  return agoraSignatureV2 === hmacSha256;
}

module.exports = {
  AgoraException,
  AgoraRecordingInProgressException,
  agoraAcquireRecording,
  agoraGenerateToken,
  agoraIsWebhookSignatureValid,
  agoraMakeRecordingUrlForChannel,
  agoraMakeRecordingUrlForFilename,
  agoraQueryRecording,
  agoraStartRecording,
  agoraStopRecording,
};

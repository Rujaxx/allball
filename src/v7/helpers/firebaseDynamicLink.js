const axios = require("axios");

const logger = require("../../../app-config/utills/winston.util");

module.exports = async function (userId, teamId, inviteType) {
  const longLink = `${
    process.env.DYNAMIC_LINK_URL
  }?userId=${userId}&teamId=${teamId.toString()}&type=${inviteType}`;

  if (!process.env.FIREBASE_REST_API_KEY) {
    logger.info(
      "firebaseDynamicLink: firebase not configured; returning dummy short link",
      { longLink }
    );
    return { shortLink: longLink };
  }

  try {
    const data = {
      dynamicLinkInfo: {
        domainUriPrefix: `${process.env.STAFF_INVITE_REDIRECT_URL}`,
        link: longLink,
        androidInfo: {
          androidPackageName: `${process.env.ANDROID_APN}`,
        },
        iosInfo: {
          iosBundleId: `${process.env.IOS_IBI}`,
          iosAppStoreId: `${process.env.IOS_APP_STORE_ID}`,
        },
      },
      suffix: {
        option: "SHORT",
      },
    };

    const config = {
      method: "post",
      url: `https://firebasedynamiclinks.googleapis.com/v1/shortLinks?key=${process.env.FIREBASE_REST_API_KEY}`,
      headers: {
        "Content-Type": "application/json",
      },
      data: data,
    };

    let response = await axios.request(config);

    console.log(JSON.stringify(response.data));
    return response.data;
  } catch (err) {
    console.log(err);
  }
};

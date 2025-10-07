const { agoraIsWebhookSignatureValid } = require("../agora");

describe("agora", () => {
  test("agoraIsWebhookSignatureValid", () => {
    process.env.AGORA_SECRET_KEY = "test";

    const body = JSON.parse(
      '{"sid":"df79bda2c440bbeea546a98337e0bbc9","noticeId":"24daf7f5d545755934c8d6901303ec19","productId":3,"eventType":31,"notifyMs":1710468368127,"payload":{"cname":"Channel65cd1887873ca00e413ce5f2","details":{"fileList":[{"fileName":"livestream/df79bda2c440bbeea546a98337e0bbc9_Channel65cd1887873ca00e413ce5f2_0.mp4","isPlayable":true,"mixedAllUser":true,"sliceStartTime":1710468352588,"trackType":"audio_and_video","uid":"0"},{"fileName":"livestream/df79bda2c440bbeea546a98337e0bbc9_Channel65cd1887873ca00e413ce5f2.m3u8","isPlayable":true,"mixedAllUser":true,"sliceStartTime":1710468352588,"trackType":"audio_and_video","uid":"0"}],"msgName":"uploaded","status":0},"sendts":1710468368036,"sequence":17,"serviceScene":"rtc_record","serviceType":2,"sid":"df79bda2c440bbeea546a98337e0bbc9","uid":"930749960"}}'
    );
    const headers = {
      "agora-signature-v2":
        "60054ead7a797c261ef2bae36aa45836d8b40e1b77a647adc7c6be398c58d784",
    };

    expect(agoraIsWebhookSignatureValid(body, headers)).toStrictEqual(true);

    expect(agoraIsWebhookSignatureValid({}, {})).toStrictEqual(false);
    expect(agoraIsWebhookSignatureValid("", {})).toStrictEqual(false);
    expect(agoraIsWebhookSignatureValid(body, {})).toStrictEqual(false);

    const bogusHeaders = {
      "agora-signature-v2": "bogus",
    };
    expect(agoraIsWebhookSignatureValid(body, bogusHeaders)).toStrictEqual(
      false
    );
  });
});

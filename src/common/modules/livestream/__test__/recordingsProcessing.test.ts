import { ffprobeForVideoDetails } from '../recordingsProcessing'

describe("ffprobeForVideoDetails", () => {
    test("it should get the recording length and resolution", async () => {
        const url = "https://ballerapp.s3.us-east-2.amazonaws.com/livestream/70bbd14b5e4167c67119be830df1a566_Channel664c311235d6991939626c99_0.mp4";
        const values = await ffprobeForVideoDetails(url);
        expect(values.videoLengthInSeconds).toBe(1013)
        expect(values.videoResolution).toBe("1920*1080")
    })
})
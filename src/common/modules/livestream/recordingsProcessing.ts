import ffprobe from "ffprobe";
import ffprobeStatic from "ffprobe-static";

/**
 * Get video resolution and length using ffprobe on the given URL.
 *
 * @param {string} videoUrl
 * @return {Promise<{videoResolution: string, videoLengthInSeconds: number}>}
 */
export async function ffprobeForVideoDetails(videoUrl: string) {
  try {
    const getVideoDetails = await ffprobe(videoUrl, {
      path: ffprobeStatic.path,
    });
    if (getVideoDetails.streams.length < 2) {
      return { videoLengthInSeconds: 0, videoResolution: "" };
    }

    const stream = getVideoDetails.streams[1];
    const videoLengthInSeconds = Math.floor(parseInt(stream.duration as string));
    const videoResolution = `${stream.width}*${stream.height}`;

    return {
      videoLengthInSeconds,
      videoResolution,
    };
  } catch (error) {
    throw new Error(
      `Failed to retrieve video details from ${videoUrl}: ${error}`
    );
  }
}


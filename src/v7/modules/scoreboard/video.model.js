const mongoose = require("mongoose");
const statVideos = new mongoose.Schema(
  {
    calendarEventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
      index: true,
    },
    recordedById: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    teamIds: {
      type: Array,
      ref: "teams",
    },
    videoUrl: {
      type: String,
    },
    videoLength: {
      type: String,
    },
    videoResolution: {
      type: String,
    },
    type: {
      type: String,
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
    views: {
      type: Number,
      default: 0,
    },
    thumbnailURL: {
      type: String,
      default: "",
    },
    status: {
      type: String,
      default: "pending",
    },
    isLocalySaved: {
      type: Boolean,
      default: false,
    },
    /**
     * This is a link to the videoId of the live stream. If this is set, then
     * the current record is _not_ a live stream, but its local recording.
     */
    liveStreamVideoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "video",
    },
    /**
     * The channelName used if this is a live stream.
     */
    liveStreamChannelName: {
      type: String,
    },
    /**
     * True if the live stream specified by this.liveStreamChannelName has
     * not been stopped.
     */
    liveStreamStatus: {
      type: Boolean,
    },
    /**
     * The resourceId given to us by Agora when we acquired a resource for
     * the recording of the live stream.
     */
    liveStreamRecordingResourceId: {
      type: String,
    },
    /**
     * The sid given to us by Agora when we started the recording of the live
     * stream.
     */
    liveStreamRecordingSid: {
      type: String,
    },
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "teams",
    },
    videoMetadata: {
      type: Object,

      // This is sample document of videoMetaData
      // videoStartTime: ,
      //  videoPauses: [
      //   {
      //     pauseRealTime:
      //     resumeRealTime:
      //   },
      //   {
      //     pauseRealTime:
      //     resumeRealTime:
      //   }
      //   ],
      //   videoStopTime:
    },
    deviceId: {
      type: String,
      default: "",
    },
    //added video logs for getting info like app versions and platform. This helps in debugging in case of missing videoMetaData and other info in videos table.
    videoLogs: {
      type: Object,
    },
  },
  {
    timestamps: true,
  }
);

const statUserVideos =
  mongoose.models.Video || mongoose.model("Video", statVideos);

module.exports = statUserVideos;

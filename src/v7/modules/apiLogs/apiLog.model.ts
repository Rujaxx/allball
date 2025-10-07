import mongoose from "mongoose";

const apiLogSchema = new mongoose.Schema(
  {
    requesterId: {
      type: mongoose.Schema.Types.ObjectId,
    },
    requesterName: {
      type: String,
    },
    requesterPhone: {
      type: String,
    },
    requesterEmail: {
      type: String,
    },
    method: {
      type: String,
    },
    query: {
      type: String,
    },
    url: {
      type: String,
    },
    route: {
      type: String,
    },
    requestHeaders: {
      type: String,
    },
    requestBody: {
      type: String,
    },
    responseStatusCode: {
      type: Number,
    },
    responseBody: {
      type: String,
    },
    duration: {
      type: Number,
    },
    error: {
      type: String,
    }
  },
  {
    timestamps: true,
  }
);

export interface ApiLog {
  method: string,
  url: string,
  route: string,
  requesterId: string | null,
  requesterName: string | null,
  requesterPhone: string | null,
  requesterEmail: string | null,
  requestHeaders: string,
  requestBody: string | null,
  query: string | null,
  responseStatusCode: number,
  responseBody: string | null,
  duration: number,
  error: string | null
};

const apiLogModel =
  mongoose.models.apiLog ||
  mongoose.model("apiLog", apiLogSchema);

export default apiLogModel;
import mongoose from "mongoose";

const apiLogSummarySchema = new mongoose.Schema(
  {
    startDate: {
      type: Date
    },
    endDate: {
      type: Date
    },
    totalCount: {
      type: Number
    },
    routes: [
      {
        _id: false,
        route: {
          type: String
        },
        count: {
          type: Number
        },
        averageDuration: {
          type: Number
        },
        maxDuration: {
          type: Number
        },
        statuses: [
          {
            _id: false,
            code: {
              type: Number
            },
            count: {
              type: Number
            }
          }
        ]
      }
    ]
  },
  {
    timestamps: true
  }
);

export interface ApiLogSummary {
  startDate: Date
  endDate: Date
  totalCount: number
  routes: {
    route: string,
    count: number,
    averageDuration: number,
    maxDuration: number,
    statuses: {code: number, count: number}[]
  }[]
};

const apiLogSummaryModel =
  mongoose.models.apiLogSummary ||
  mongoose.model("apiLogSummary", apiLogSummarySchema);

export default apiLogSummaryModel;
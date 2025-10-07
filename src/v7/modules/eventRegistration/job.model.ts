import mongoose from "mongoose";

const jobSchema = new mongoose.Schema(
  {
    source: {
      type: String,
      default: "",
    },
    target: {
      type: String,
      default: "",
    },
    status: {
      type: String,
      default: "",
    },
    message: {}
  },
  {
    timestamps: true,
  }
);

const JobModel =
  mongoose.models.Job ||
  mongoose.model("Job", jobSchema);

export default JobModel;
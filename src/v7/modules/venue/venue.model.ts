import mongoose from "mongoose";
const Schema = mongoose.Schema;

const venueSchema = new mongoose.Schema(
  {
    venueName: {
      type: String,
    },
    venueNotes: {
      type: String,
    },
    courtId: {
      type: [Schema.Types.ObjectId],
      ref: "court",
    },
    defaultTimeIncrement: {
      type: String,
    },
    paymentTerms: {
      type: String,
    },
    days: {
      type: String,
    },

    venueLogo: {
      type: String,
      default: "",
    },
    venueAddress: {
      address: {
        type: String,
      },
      state: {
        type: String,
      },
      city: {
        type: String,
      },
      zipCode: {
        type: String,
      },
      formattedAddress: {
        type: String
      },
      // latitude: {
      //   type: String,
      // },
      // longitude: {
      //   type: String,
      // },
    },
    venueLocation: {
      // GeoJSON Point
      type: {
        type: String,
        enum: ["Point"],
        required: false,
        default: "Point",
      },
      coordinates: {
        type: [Number],
        index: "2dsphere",
        required: false,
        default: [33.924, 38.7336],
      },
    },

    manager: {
      name: {
        type: String,
      },
      email: {
        type: String,
      },
      phone: {
        type: String,
      },
    },

    scheduleManager: {
      name: {
        type: String,
      },
      email: {
        type: String,
      },
      phone: {
        type: String,
      },
    },

    paymentManager: {
      name: {
        type: String,
      },
      email: {
        type: String,
      },
      phone: {
        type: String,
      },
    },
    facilityManager: {
      name: {
        type: String,
      },
      email: {
        type: String,
      },
      phone: {
        type: String,
      },
    },
    createdBy: {
      type: mongoose.Types.ObjectId,
      ref: "profile",
    },
    updatedBy: {
      type: mongoose.Types.ObjectId,
      ref: "profile",
    },
    isDelete: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

const venue = mongoose.models.venue || mongoose.model("venue", venueSchema);

export default venue;

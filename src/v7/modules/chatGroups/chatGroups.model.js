const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const chatGroupSchema = new mongoose.Schema(
  {
    teamId: {
      type: Schema.Types.ObjectId,
      ref: "team",
    },
    groupId: {
      type: String,
    },
    eventId: {
      type: Schema.Types.ObjectId,
      ref: "event",
    },
  },
  {
    timestamps: true,
  }
);

//WILL ADD WHEN NEEDED
// chatGroupSchema.pre("save", async function (next) {
//   const existingGroup = await chatGroup.findOne({ groupId: this.groupId });
//   if (existingGroup) {
//     console.log("Duplicate groupId.");
//     return ;
//   }
//   next();
// });
chatGroupSchema.index({ groupId: 1 });
chatGroupSchema.index({ teamId: -1 });

const chatGroup =
  mongoose.models.chatGroup || mongoose.model("chatGroup", chatGroupSchema);

module.exports = chatGroup;

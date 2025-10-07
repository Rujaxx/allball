const mongoose = require("mongoose");
const groupSchema = new mongoose.Schema(
    {
     name: {
        type: String,
        required: true,
      },
     abbreviation: {
        type: String,
      }, 
    statCategoryId:{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'statCategory',
      required: true,
    },
    displayPosition:{
      type: String,
    }, 
     uniqueKey:{
      type: String,
     }  
    },
    {
      timestamps: true,
    }
  );

  const statGroup =
  mongoose.models.statGroup ||
  mongoose.model("statGroup", groupSchema);

module.exports = statGroup;
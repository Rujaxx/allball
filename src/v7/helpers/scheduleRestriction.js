const RestrictionModel = require("../modules/schedulegames/restrictionmodule/restrictionStatus.model");
const GeneralRestriction = require("../modules/eventSchedule/generalRestriction.model");

exports.executeRestrictions = async (scheduleData) => {
  let obj = {
    eventid: scheduleData.eventid,
    scheduleid: scheduleData.scheduleid,
    restrictions: "",
    status: scheduleData.status,
  };
  opponetSameCityRestriction(obj);
  opponetSameOrganizationRestriction(obj);
};

async function opponetSameCityRestriction(data) {
  let restrictionType = "sameCity";
  let condition = {
    eventid: data.eventid,
    type: restrictionType,
  };

  if (getRestrictionBool(condition)) {
    // check restriction between the teams for a two team can play against each other with same city
    data.restrictions = "";
    insertRestriction(data);
  }
}

async function opponetSameOrganizationRestriction(data) {
  let restrictionType = "sameOrganization";
  let condition = {
    eventid: data.eventid,
    type: restrictionType,
  };

  if (getRestrictionBool(condition)) {
    data.restrictions = "";
    insertRestriction(data);
  }
}

async function getRestrictionBool(condition) {
  let result = await GeneralRestriction.findOne({ event: condition.eventid })
    .select(condition.type)
    .lean();
  if (result) {
    if (result.condition.type == true) return true;
    else return false;
  } else {
    return false;
  }
}

async function insertRestriction(data) {
  await RestrictionModel.create(data);
}

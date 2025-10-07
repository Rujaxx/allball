import mongoose from "mongoose";
import { indexByProperty } from "../../common/helpers/dict-utils";

const staffShiftCounts = (staffShifts:any []) => {
    const assignedShifts = staffShifts.filter(
        (x:any) => x.assignedStaffId
      );

      const groupedByStaffType = indexByProperty(staffShifts,(x: any) => x.staffType)
      const assignedByStaffType = indexByProperty(assignedShifts,(x: any) => x.staffType)
      
    return {
        total: staffShifts.length,
        assignedShifts: assignedShifts.length,
        refereeAssigned: assignedByStaffType["referee"]?.length ?? 0,
        clockManagerAssigned: assignedByStaffType["clockManager"]?.length ?? 0,
        scorekeeperAssigned: assignedByStaffType["scorekeeper"]?.length ?? 0,
        refereeTotal: groupedByStaffType["referee"]?.length ?? 0,
        clockManagerTotal:  groupedByStaffType["clockManager"]?.length ?? 0,
        scorekeeperTotal:  groupedByStaffType["scorekeeper"]?.length ?? 0,
      }
}

const staffLevelPipeline = (organizationid:string) => {
return [ {
    $lookup: {
      from: "staffs",
      as: "staffLevelDetail",
      pipeline: [
        {
          $match: {
            type: "referee",
            $expr: {
              $eq: ["$user", "$$staffId"],
            },
            organizationid: new mongoose.Types.ObjectId(organizationid),
          },
        },
        {
          $project: {
            level: 1,
          },
        },
      ],
    },
  },
  {
    $unwind: {
      path: "$staffLevelDetail",
      preserveNullAndEmptyArrays: true,
    },
  }]
}

module.exports = {
    staffShiftCounts,
    staffLevelPipeline,
}




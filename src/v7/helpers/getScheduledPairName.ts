/* eslint-disable no-console */
/* eslint-disable no-prototype-builtins */
import DivisionModel from "../modules/division/division.model";
import {
  makePairName,
} from "../../common/modules/game/gamePairNames";

export const getPairName = async (leftDivisionId: string, awayDivisionId: string) => {
  const leftDivision = await DivisionModel.findById(leftDivisionId);
  const awayDivision =
    leftDivisionId === awayDivisionId
      ? leftDivision
      : await DivisionModel.findById(awayDivisionId);
  return makePairName(leftDivision, awayDivision);
};

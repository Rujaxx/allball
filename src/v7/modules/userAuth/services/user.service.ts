import AccountModel from "../user.model";
import mongoose from "mongoose";

export const getPlainUser = async (userId: string) => {
  try {
    return AccountModel.findOne({ _id: userId }).lean();
  } catch (error) {
    console.error(error);
    return null
  }
}

export const getUserProfileIds = async (userId: string) => {
  try {
    const user = await getPlainUser(userId)

    if(user){
      return user.profiles.map((profileId: mongoose.Schema.Types.ObjectId) => {
        return profileId.toString()
      })
    }
  } catch (error) {
    console.error(error);
    return []
  }
}

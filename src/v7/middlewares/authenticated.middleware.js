const mongoose = require("mongoose");
const { verifyToken } = require("../helpers/jwt.helper");
const UserModel = require("../modules/userAuth/user.model");
const ProfileModel = require("../modules/profile/profile.modal")
const authenticated = async (req, res, next) => {
  try {
    if (!req.headers.authorization) {
      return res.status(401).json({
        status: false,
        statusCode: 401,
        statusMessage: "Access token not found",
      });
    }

    const token = req.headers.authorization.split(" ");
    req.user = await verifyToken(token[1].trim());
    let result = await UserModel.findById(req.user.id).lean();
    let profile = await ProfileModel.findById(req.user.id).lean();

    if (profile) {
      let account = await UserModel.findById(profile?.accountId).select([
        "phone",
      ]);
      if (req.user.phone != account.phone) {
        return res.status(422).json({
          status: false,
          statusCode: 422,
          statusMessage:
            "User phone number updated, please login with updated phone number.",
        });
      }

      if (profile.isDelete == true) {
        return res.status(422).json({
          status: false,
          statusCode: 422,
          statusMessage: "User profile deleted by someone.",
        });
      }
    }
    if(!profile && !result){
      return res.status(404).json({
        status: false,
        statusCode: 404,
        statusMessage: "User not found.",
      });
    }

    // first check from db if user has changed the password and then check if db save 6 digit is same with token seckey
    if (
      result &&
      // eslint-disable-next-line no-prototype-builtins
      result.hasOwnProperty("resetpass") &&
      result.resetpass != "false"
    ) {
      if (result.isDelete) {
        return res.status(401).json({
          status: false,
          statusCode: 401,
          statusMessage: "User deleted.",
          loginshouldRedirect: true,
        });
      }
      // eslint-disable-next-line no-prototype-builtins
      if (req.user.hasOwnProperty("seckey") && req.user.seckey) {
        // eslint-disable-next-line no-empty
        if (req.user.seckey === result.resetpass) {
        } else {
          return res.status(401).json({
            status: false,
            statusCode: 401,
            statusMessage: "Please Login, password has changed",
            loginshouldRedirect: true,
          });
        }
      } else {
        return res.status(401).json({
          status: false,
          statusCode: 401,
          statusMessage: "Please Login, password has changed",
          loginshouldRedirect: true,
        });
      }
    }

    if (result) {
      req.apiRequestFrom = "web";
      req.defaultProfileId = result?.defaultProfileId;
    }
    next();
  } catch (error) {
    console.log("authenticated middleware error", error);
    next(error);
  }
};

const adminAuthenticated = async (req, res, next) => {
  try {
    if (!req.headers.authorization) {
      return res.status(401).json({
        status: false,
        statusCode: 401,
        statusMessage: "Access token not found",
      });
    }

    const token = req.headers.authorization.split(" ");
    req.user = await verifyToken(token[1].trim());
    if (req.user.role != "admin") {
      return res.status(401).json({
        status: false,
        statusCode: 401,
        statusMessage: "Access Denied",
      });
    }

    next();
  } catch (error) {
    console.log("adminAuthenticated middleware error", error);
    next();
  }
};

// Grant access to specific roles
const authorize =  (...roles) => {
  return  (req, res, next) => {
    // let userData = await ProfileModel.aggregate([
    //   {
    //     $match: {
    //       _id:  mongoose.Types.ObjectId(req.user.id),
    //     },
    //   },
    //   {
    //     $lookup: {
    //       from: "users",
    //       localField: "accountId",
    //       foreignField: "_id",
    //       as: "data",
    //       pipeline: [
    //         {
    //           $project: {
    //             accessPermissions: 1,
    //           },
    //         },
    //       ],
    //     },
    //   },
    //   {
    //     $unwind: {
    //       path: "$data",
    //       preserveNullAndEmptyArrays: true,
    //     },
    //   },
    //   {
    //     $project: {
    //       accessarray: "$data.accessPermissions",
    //     },
    //   },
    // ]);
    try {
      if (!roles.includes(req.user.role)) {
        return res.status(401).json({
          status: false,
          statusCode: 401,
          statusMessage: "Access Denied",
        });
      }
    } catch (error) {
      console.log("authorize middleware error", error);
    }
    next();
  };
};

module.exports = {
  authenticated,
  adminAuthenticated,
  authorize,
};

import mongoose, { Types, ObjectId } from "mongoose";
import OrganizationModel, { Organization } from "./organization.model";
import AccountModel from "../userAuth/user.model";
import ProfileModel from "../profile/profile.modal";
import TeamModel from "../teams/team.model";
import UserOrganizationModel, { UserOrganization } from "./userOrganization.model";
import { sendResponse } from "../../helpers/requestHandler.helper";
import { generateInviteCode } from "../../helpers/inviteCode.helper";
import logger from "../../../../app-config/utills/winston.util";

import { String } from "aws-sdk/clients/appstream";
import { name } from "aws-sdk/clients/importexport";
// Import express types
import { Request, Response, NextFunction } from "express";

import {Client} from "@googlemaps/google-maps-services-js";

// Define extended Request type to handle properties added by middleware
interface OrgRequest extends Request {
  user: any
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description  Organization onboarding form
 */
exports.createOrganization = async (req: OrgRequest, res: Response, next: NextFunction) => {
  try {
    const userData = await AccountModel.findById(req.user.id).lean();
    if (!userData) {
      return sendResponse(res, false, 404, "User not found.");
    }
    req.body.createdBy = req.user.id;
    req.body.updatedBy = req.user.id;
    req.body.name = req.body.nameOfOrganization;
    let findOrganization = await OrganizationModel.findOne({
      name: req.body.nameOfOrganization.toLowerCase(),
      isDeleted: false,
    }).lean();
    if (findOrganization) {
      return sendResponse(
        res,
        false,
        400,
        "Organization already exists with same name."
      );
    }
    findOrganization = await OrganizationModel.findOne({
      createdBy: req.user.id,
      isDeleted: false,
    }).lean();
    if (findOrganization) {
      return sendResponse(
        res,
        false,
        400,
        "You have already added an organization."
      );
    }

    req.body.inviteCode = await generateInviteCode('organization');
    req.body.exclusiveMarketingStatus = "Non-exclusive";

    const newOrganization = await OrganizationModel.create(req.body);
    await AccountModel.findByIdAndUpdate(req.user.id, {
      $set: {
        organizationid: newOrganization._id,
        accessPermissions: ["events", "staffing", "venues", "teams", "users"],
      },
    }).lean();
    const teamObj = createTeamObject(newOrganization);
    await TeamModel.create(teamObj);
    await UserOrganizationModel.findOneAndUpdate(
      {
        userid: userData._id,
        organizationid: newOrganization._id,
      },
      {
        $set: {
          userid: userData._id,
          organizationid: newOrganization._id,
          accessPermissions: ["events", "staffing", "venues", "teams", "users"],
        },
      },
      {
        upsert: true,
      }
    ).lean();
    return sendResponse(
      res,
      true,
      200,
      "Organization added successfully.",
      newOrganization
    );
  } catch (error) {
    logger.error("organization.controller.createOrganization internal error", {
      error,
    });
    next(error);
  }
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description  Organization onboarding form
 */
exports.updateOrganization = async (req: OrgRequest, res: Response, next: NextFunction) => {
  try {
    const userData = await AccountModel.findOne({ _id: req.user.id }).lean();
    if (!userData) {
      return sendResponse(res, false, 404, "User not found.");
    }

    const organizationId = req.params?.id;

    if (!organizationId || typeof organizationId !== "string") {
      return sendResponse(res, false, 400, "Query parameter 'id' is either missing or incorrectly formatted.");
    }

    let organization = await OrganizationModel.findById(organizationId).lean();

    if (!organization) {
      return sendResponse(res, false, 404, "Organization not found.");
    }

    if (organization.createdBy.toString() != userData._id.toString()) {
      return sendResponse(res, false, 400, "You are not allowed to edit.");
    }

    // TODO - remove all mutations of req.body
    req.body.updatedBy = userData._id;
    req.body.name = req.body.nameOfOrganization;
    const findOrganization = await OrganizationModel.findOne({
      name: req.body.nameOfOrganization.toLowerCase(),
      isDeleted: false,
      _id: { $ne: organizationId },
    }).lean();
    if (findOrganization) {
      return sendResponse(
        res, 
        false,
        400,
        "Organization already exist with same name."
      );
    }

    if (!req.body.inviteCode) {
      req.body.inviteCode = await generateInviteCode('organization');
    }
    if (!req.body.exclusiveMarketingStatus) {
      req.body.exclusiveMarketingStatus = "Non-exclusive";
    }

    organization = await OrganizationModel.findByIdAndUpdate(
      organizationId,
      {
        // TODO - seperate out parameters to not rely on req.body structure
        $set: { ...req.body },
      },
      { new: true, runValidators: true }
    ).lean();

    const teamObj = createTeamObject(organization);
    await TeamModel.findOneAndUpdate(
      { organizationid: organization._id },
      { $set: teamObj }
    ).lean();

    return sendResponse(
      res,
      true,
      200,
      "Organization updated successfully.",
      organization
    );
  } catch (error) {
    logger.error("organization.controller.updateOrganization internal error", {
      error,
    });
    next(error);
  }
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description  Organization get by id
 */
exports.getOrganization = async (req: OrgRequest, res: Response, next: NextFunction) => {
  try {
    const organizationId = req.params?.id;

    if (!organizationId || typeof organizationId !== "string") {
      return sendResponse(res, false, 400, "Query parameter 'id' is either missing or incorrectly formatted.");
    }

    const organization = await OrganizationModel.findById(organizationId).lean();

    if (!organization) {
      return sendResponse(res, false, 404, "Organization not found.");
    }
    return sendResponse(
      res,
      true,
      200,
      "Organization fetched successfully.",
      organization
    );
  } catch (error) {
    logger.error("organization.controller.getOrganization internal error", {
      error,
    });
    next(error);
  }
};

/**
 * @method queryOrganizations
 * @description Queries organizations based on custom search criteria supplied by the user
 * @returns {Object}
 */
exports.queryOrganizations = async (req: OrgRequest, res: Response, next: NextFunction) => {
  try {
    if (!req?.body?.queryParams || typeof req?.body?.queryParams !== "object") {
      return sendResponse(res, false, 400, "'queryParams' in request body must be an object");
    }
    
    let conditions: any = { isDeleted: false };
    for (const [field, value] of Object.entries(req.body.queryParams)) {
      conditions[field] = value;
    }

    if (Object.keys(conditions).length === 0) {
      return sendResponse(res, false, 400, "'queryParams' must have at least one entry");
    }
    
    const fields: String[] = req?.body?.fields || [];
    if (!Array.isArray(fields)) {
      return sendResponse(res, false, 400, "'fields' in request body must be an array of strings");
    }
    
    const limit: number = req?.body?.limit || 5;
    
    const organizations = await OrganizationModel.find(conditions)
      .select(fields)
      .limit(limit)
      .lean();
   
    return sendResponse(
      res,
      true,
      200,
      "Organizations fetched successfully",
      organizations,
      organizations.length
    );
  } catch (error) {
    logger.error("organization.controller.queryOrganizations internal error", {
      error,
    });
    next(error);
  }
};

/**
 * @method searchOrganizations
 * @description Searches for organizations by name in both the DB and Google Places API
 * @returns {Object}
 */
exports.searchOrganizations = async (req: OrgRequest, res: Response, next: NextFunction) => {
  try {
    const searchName = req?.body?.searchName;
    if (!searchName) {
      return sendResponse(res, false, 400, "Request is missing 'searchName' parameter");
    }
    
    // Search the database for organizations with a similar name
    let conditions: any = { isDeleted: false };
    const fuzzySearch = searchName.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, "\\$&");
    const searchRegex = new RegExp(fuzzySearch, 'gi');
    conditions.nameOfOrganization = searchRegex;

    const fields: String[] = req?.body?.allBallFields || [];
    if (!Array.isArray(fields)) {
      return sendResponse(res, false, 400, "'allBallFields' in request body must be an array of strings");
    }
    
    const limit: number = req?.body?.limit || 5;
    
    const organizations = await OrganizationModel.find(conditions)
      .select(fields)
      .limit(limit)
      .lean();
   
    // Search Google Places API for nearby locations with a similar name
    const googleClient = new Client({});

    const googleResponse: any = await googleClient.placeAutocomplete({
      params: {
        input: searchName,
        key: process.env.GOOGLE_API_KEY || ""
      }
    });

    const googleResults: [{
      _id: string,
      name: string,
      address: string
    }] = googleResponse?.data.predictions.map((prediction: any) => {
      return {
          _id: "",
          name: prediction.structured_formatting.main_text,
          address: prediction.description,
      }
    }) || [];

    const responseData = {
      allBall: organizations,
      google: googleResults
    };
      return sendResponse(
      res,
      true,
      200,
      "Organizations fetched successfully",
      responseData,
      responseData.allBall.length + responseData.google.length
    );
  } catch (error) {
    logger.error("organization.controller.searchOrganizations internal error", {
      error,
    });
    next(error);
  }
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description  Organization delete by id
 */
exports.deleteOrganization = async (req: OrgRequest, res: Response, next: NextFunction) => {
  try {
    const organizationId = req.params?.id;

    if (!organizationId || typeof organizationId !== "string") {
      return sendResponse(res, false, 400, "Query parameter 'id' is either missing or incorrectly formatted.");
    }

    const organization = await OrganizationModel.findById(organizationId).lean();

    if (!organization) {
      return sendResponse(res, false, 404, "Organization not found.");
    }
    await OrganizationModel.findByIdAndUpdate(organizationId, {
      $set: { isDeleted: true },
    }).lean();

    return sendResponse(res, true, 200, "Organization deleted successfully.");
  } catch (error) {
    logger.error("organization.controller.deleteOrganization internal error", {
      error,
    });
    next(error);
  }
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description  Get list associated organization by userid
 */
exports.getUserOrganizations = async (req: OrgRequest, res: Response, next: NextFunction) => {
  try {
    const user = await AccountModel.findById(req.user.id).lean();
    if (!user) {
      return sendResponse(res, false, 404, "User not found.");
    }

    if (user.organizationid) {
      await UserOrganizationModel.findOneAndUpdate(
        {
          userid: user._id,
          organizationid: user.organizationid,
        },
        {
          $set: {
            userid: req.user.id,
            organizationid: user.organizationid,
            accessPermissions: user.accessPermissions,
          },
        },
        {
          upsert: true,
        }
      ).lean();
    }
    let organizations = await UserOrganizationModel.find({ userid: user._id })
      .populate(
        "organizationid",
        "nameOfOrganization organizationLogo isDeleted"
      )
      .lean();
    organizations = JSON.parse(JSON.stringify(organizations));
    organizations = organizations.filter((single: any) => {
      if (!single.organizationid?.isDeleted) {
        return single;
      }
    });

    return sendResponse(
      res,
      true,
      200,
      "Organizations fetched successfully.",
      organizations
    );
  } catch (error) {
    logger.error(
      "organization.controller.getUserOrganizations internal error",
      {
        error,
      }
    );
    next(error);
  }
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description  Returns a list of registered organizations associated with the given profile ID
 *  Expects either a "profileId" query parameter or an "id" value in the Authentication header that corresponds
 *  to the ID of a valid profile.
 * 
 *  Returns an array of the organizations registered to the profile with the following information:
 *  {
      "id": {String} organization ID,
      "dateAdded": {String} UTC date/time string of when the registration happened,
      "reasonAdded": {String} description of why registration happened,
      "logoUrl": {String} URL path to S3 bucket location of organization's uploaded logo,
      "name": {String} name of organization,
      "inviteCode": {String} organization invite code for manually registering to this organization,
      "website": {String} organization website url provided by org creator
    }
 */
exports.getProfileRegisteredOrganizations = async (req: OrgRequest, res: Response, next: NextFunction) => {
  try {
    let profileId;

    // First check if a profile ID was passed in the query parameters
    if (req.query.profileId) {
      profileId = new Types.ObjectId(req.query.profileId as string);
    }

    // If not, try to get a profile ID from the authenticated user
    if (!profileId && req.user.id) {
      profileId = new Types.ObjectId(req.user.id as string);
    }

    if (!profileId) {
      return sendResponse(res, false, 404, "No Profile ID provided. 'profileId' must be in query string or a valid 'id' must be in Authorization header.")
    }

    // Retrieve the profile matching the authenticated user
    const profile = await ProfileModel.findById(profileId)
      .select("registeredOrganizations")  
      .lean();

    if (!profile) {
      return sendResponse(res, false, 404, "Profile not found.", { profileId });
    }

    let returnData = [];

    if (
      profile.registeredOrganizations && 
      Array.isArray(profile.registeredOrganizations)
    ) {
      
      // Retreive additional information about each organization
      const organizationIds = profile.registeredOrganizations.map((org: any) => org.id);
      const organizationData: {
        _id: "string",
        nameOfOrganization: "string",
        organizationLogo: "string",
        organizationUrl: "string",
        inviteCode: "string"
      }[] = await OrganizationModel.find({
        _id: {$in: organizationIds}
      })
        .select({
          nameOfOrganization: 1,
          organizationLogo: 1,
          organizationUrl: 1,
          inviteCode: 1
        })
        .lean();

      // Group the organization data by ID for easier searching
      let organizationsById: any = {};
      for (let organization of organizationData) {
        organizationsById[organization._id] = organization;
      }

      // Build a return object for each organization registered to the profile
      for (let organization of profile.registeredOrganizations) {
        let orgInfoToReturn: {
          id: string,
          dateAdded: string,
          reasonAdded: string,
          logoUrl?: string,
          name?: string,
          inviteCode?: string,
          website?: string
        } = {
          id : organization.id,
          dateAdded: organization.dateAdded,
          reasonAdded: ""
        };

        // Translate reasonAdded into something more readable to the frontend
        let reasonAdded;
        switch (organization.reasonAdded) {
          case "user joined team registered to event":
            reasonAdded = "Participated in their event";
            break;
          case "Team registered for event":
            reasonAdded = "Participated in their event";
            break;
          case "user registered with organization invite code":
            reasonAdded = "Added Org All Ball Code";
            break;
          default:
            reasonAdded = "Automatically added by system";
        }
        orgInfoToReturn.reasonAdded = reasonAdded;

        // Add the rest of the organization data if any was found
        const orgData = organizationsById[organization.id];
        if (orgData) {
          orgInfoToReturn.logoUrl = orgData.organizationLogo ? 
            "https://ballerapp.s3.us-east-2.amazonaws.com/" + orgData.organizationLogo :
            "";
          orgInfoToReturn.name = orgData.nameOfOrganization;
          orgInfoToReturn.inviteCode = orgData.inviteCode;
          orgInfoToReturn.website = orgData.organizationUrl;
        }

        // Add this organization's information to the return data collection
        returnData.push(orgInfoToReturn);
      }
    }

    return sendResponse(
      res,
      true,
      200,
      "Organizations related to profile fetched successfully.",
      returnData,
      returnData.length
    );
  } catch (error) {
    logger.error(
      "organization.controller.getProfileRegisteredOrganizations internal error",
      { error }
    );
    next(error);
  }
}

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description  Removes one or more registered organizations from a given profile
 *  Expects either a "profileId" parameter in the request body or an "id" value in the Authentication header that corresponds
 *  to the ID of a valid profile. Also expects an array of one or more organization IDs to remove from the profile
 *  Request Body:
 *  {
 *    "profileId": {String} profile ID,
 *    "organizationIds": Array[{String}] list of all the organization IDs to remove from this profile (if they are present)
 *  }
 */
exports.removeRegisteredOrganizationsFromProfile = async (req: OrgRequest, res: Response, next: NextFunction) => {
  try {
    let profileId;

    // First check if a profile ID was passed in the request body
    if (req.body.profileId) {
      profileId = new Types.ObjectId(req.body.profileId);
    }

    // If not, try to get a profile ID from the authenticated user
    if (!profileId && req.user.id) {
      profileId = new Types.ObjectId(req.user.id);
    }

    if (!profileId) {
      return sendResponse(res, false, 404, "No Profile ID provided. 'profileId' must be in request body or a valid 'id' must be in Authorization header.")
    }

    // Next confirm that the request contains at least one organization ID to remove
    const organizationsToRemove = req.body?.organizationIds;
    if (
      !organizationsToRemove ||
      !Array.isArray(organizationsToRemove) || 
      organizationsToRemove.length === 0
    ) {
      return sendResponse(res, false, 404, "No organization IDs provided. 'organizationIds' must be in the request body and must be an array with at least one element");
    }

    // Retrieve the profile matching the authenticated user
    const profile = await ProfileModel.findById(profileId)
      .select("registeredOrganizations")  
      .lean();

    if (!profile) {
      return sendResponse(res, false, 404, "Profile not found.", { profileId: profileId });
    }

    // Build a new collection of registered organizations for the profile by removing the requested ones
    let updatedProfileOrganizations = profile.registeredOrganizations.filter((org: any) => {
      return !organizationsToRemove.includes(org.id.toString())
    });

    // If none of the requested organizations are on the profile return an error
    if (updatedProfileOrganizations.length === profile.registeredOrganizations.length) {
      return sendResponse(res, false, 404, "Provided organizations are not registered to the selected profile.", { organizationIds: organizationsToRemove });
    }

    // Update the profile with the new registerd Organizations
    await ProfileModel.findByIdAndUpdate(
      profileId,
      {
        $set: {
          registeredOrganizations: updatedProfileOrganizations,
        },
      }
    );

    return sendResponse(
      res,
      true,
      200,
      "Selected organizations related to profile removed successfully."
    );
  } catch (error) {
    logger.error(
      "organization.controller.removeRegisteredOrganizationsFromProfile internal error",
      { error }
    );
    next(error);
  }
}

/**
 * Creates a team object with properties extracted from team name and organization information.
 *
 * @param {object} organization An object containing organization details.
 * @param {string} organization._id  The unique identifier of the organization.
 * @param {string} organization.nameOfOrganization  Organization name.
 * @param {string} organization.organizationLogo  The URL or path to the organization's logo.
 * @param {string} organization.createdBy  The userid who created the organization.
 * @param {string} organization.updatedBy  The userid who last updated the organization.
 * @param {string} organization.address  The organization's address.
 * @param {object} organization.location The organization's location object.
 * @param {array} organization.location.coordinates longitude,latitude of organization.
 * @returns {object} A team object with the specified properties.
 */
const createTeamObject = (organization: any) => {
  const teamName = organization.nameOfOrganization
    .trim()
    .replace(/ +/g, " ")
    .replace(/(^\w{1})|(\s+\w{1})/g, (letter: String) => letter.toUpperCase());
  return {
    name: teamName,
    teamNameOnJersey: teamName,
    teamNameOnTournaments: teamName,
    logo: organization.organizationLogo,
    organizationAdded: true,
    organizationid: organization._id,
    createdBy: organization.createdBy,
    updatedBy: organization.updatedBy,
    "location.coordinates": organization.location.coordinates,
    address: organization.address,
  };
};

import { Response } from "express"; // Import Response type from express
import logger from "../../../utils/winston.util";
import SportCategoryData from "../../../seeder/sportCategory.seeder";
import SportCategoryModel, { SportCategoryT } from "../models/sportCategory.model";
import mongoose from "mongoose";
import SportCategoryTagModel from "../models/sportCategoryTag.model";
import SportCategoryTagData from "../../../seeder/sportCategoryTag.seeder";

const SportModel = require("../../scoreboard/sport.model");

export const seederSaveSportCategoryData = async (res: Response): Promise<void> => {
  try {
    const dataCount = await SportCategoryModel.countDocuments();
    if (dataCount === 0) {
      await SportCategoryModel.create(SportCategoryData);
    }

    // Seed category tags
    const tagsCount = await SportCategoryTagModel.countDocuments();
    if (tagsCount === 0) {
      await SportCategoryTagModel.create(SportCategoryTagData);
    }
  } catch (error) {
    logger.error(error);
  }
};

export const getSportCategoryCatalogBySport = async (sportId: string) => {
  try {
    return await SportCategoryModel.aggregate([
      {
        $match: {
          sportId: new mongoose.Types.ObjectId(sportId),
          organizationId: null,
          teamId: null,
          profileId: null,
          publicLibrary: null,
          parent: { $ne: null }
        }
      },
      {
        $lookup: {
          from: 'sportcategories',
          localField: 'parent',
          foreignField: '_id',
          as: 'parentCategory'
        }
      },
      {
        $unwind: {
          path: '$parentCategory',
          preserveNullAndEmptyArrays: true
        }
      },
      {
        $sort: { // Sort subcategories by name ascending order
          name: 1
        }
      },
      {
        $lookup: {
          from: 'sportcategorytags',
          localField: 'availableTags',
          pipeline: [
            {
              $project: {
                title: 1,
              },
            },
          ],
          foreignField: '_id',
          as: 'tags',
        },
      },
      {
        $group: {
          _id: '$parent',
          categoryName: { $first: '$parentCategory.name' },
          categoryIcon: { $first: '$parentCategory.icon' },
          subcategories: {
            $push:
              {
                _id: '$_id',
                name: '$name',
                tags: '$tags',
              }
          }
        }
      },
      {
        $sort: { // Sort categories by name ascending order
          categoryName: 1
        }
      },
      {
        $project: {
          categoryName: 1,
          categoryIcon: 1,
          subcategories: 1
        }
      }
    ]).exec()
  } catch (error) {
    console.error(error);
    return null
  }
}

export const getSportCategoryLibrary = async (
  sportId: string,
  isPublic: boolean,
  organizationId?: string,
  teamId?: string,
  profileId?: string
): Promise<SportCategoryT[]> => {
  const organizationIdValue = organizationId ? new mongoose.Types.ObjectId(organizationId) : undefined;
  const teamIdValue = teamId ? new mongoose.Types.ObjectId(teamId) : undefined;
  const profileIdValue = profileId ? new mongoose.Types.ObjectId(profileId) : undefined;
  const publicLibraryValue = isPublic ? isPublic : undefined;

  const matchCriteria = {
    $and: [
      { sportId: new mongoose.Types.ObjectId(sportId) },
      { organizationId: organizationIdValue },
      { teamId: teamIdValue },
      { profileId: profileIdValue },
      { publicLibrary: publicLibraryValue },
    ],
  };

  const categories = await SportCategoryModel.aggregate([
    { $match: matchCriteria },
    {
      $lookup: {
        from: 'sportcategories', // First lookup to get immediate parents (sub-category)
        localField: 'parent',
        foreignField: '_id',
        as: 'subcategory',
      },
    },
    {
      $unwind: {
        path: '$subcategory',
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $lookup: {
        from: 'sportcategories', // Second lookup to get the upper second level parent
        localField: 'subcategory.parent',
        foreignField: '_id',
        as: 'category',
      },
    },
    {
      $unwind: {
        path: '$category',
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $lookup: {
        from: 'folders', // Lookup to get the folders for each sport category
        localField: '_id',
        foreignField: 'sportSubcategoryId',
        as: 'folders',
      },
    },
    {
      $group: {
        _id: '$category._id', // Group by the upper second level parent (category)
        categoryName: { $first: '$category.name' }, // Get the name of the upper parent (category)
        categoryIcon: { $first: '$category.icon' }, // Get the icon of the upper parent (category)
        categoryLibraries: {
          $push: {
            _id: '$_id',
            name: '$subcategory.name',
            image: '$subcategory.image',
            folderCount: { $size: '$folders' }, // Count the number of folders
          },
        }, // Push all child categories into an array
      },
    },
    {
      $match: {
        'categoryLibraries.folderCount': { $gt: 0 }, // Filter categories with folderCount > 0
      },
    },
    {
      $project: {
        _id: 1,
        categoryName: 1,
        categoryIcon: 1,
        categoryLibraries: {
          $filter: {
            input: '$categoryLibraries',
            as: 'category',
            cond: { $gt: ['$$category.folderCount', 0] }, // Filter categories with folderCount > 0
          },
        },
      },
    },
  ]).exec();

  return categories;
};

export const getPrivateSportCategoryLibrary = async (sportCategoryId: string, type: "org" | "team" | "personal", id: string) => {
  const whereCondition = {
    parent: new mongoose.Types.ObjectId(sportCategoryId),
    organizationId: type === "org" ? id : undefined,
    teamId: type === "team" ? id : undefined,
    profileId: type === "personal" ? id : undefined
  }

  try {
    return await SportCategoryModel.findOne(whereCondition).lean();
  } catch (error) {
    console.error(error);
    return null
  }
}

export const getPublicSportCategoryLibrary = async (sportCategoryId: string) => {
  try {
    return await SportCategoryModel.findOne({
      parent: new mongoose.Types.ObjectId(sportCategoryId),
      publicLibrary: true
    }).lean();
  } catch (error) {
    console.error(error);
    return null
  }
}

export const createSportCategoryLibrary = async (sportCategoryId: string, type: "org" | "team" | "personal" | "public", id?:string) => {
  try {
    const sportCategory = await SportCategoryModel.findOne({
      _id: new mongoose.Types.ObjectId(sportCategoryId),
    }).lean();

    if(!sportCategory)
      throw new Error("Sport category not found");

    const sportCategoryLibraryData = {
      name: sportCategory?.name,
      parent: sportCategory?._id,
      sportId: sportCategory?.sportId,
      organizationId: type === "org" ? id : undefined,
      teamId: type === "team" ? id : undefined,
      profileId: type === "personal" ? id : undefined,
      publicLibrary: type === "public" ? id : undefined
    }

    return await new SportCategoryModel(sportCategoryLibraryData).save();
  } catch (error) {
    console.error(error);
    return null
  }
}

export const getSportData = async (sportId: string) => {
  try {
    return await SportModel.findOne({"_id": new mongoose.Types.ObjectId(sportId)})
      .populate({
        path: 'availableFolderSections', // Add nested FolderSections documents
        select: 'name description icon',
      })
      .lean();
  } catch (error) {
    console.error(error);
    return null
  }
}
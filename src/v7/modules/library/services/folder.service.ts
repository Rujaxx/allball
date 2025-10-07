import logger from '../../../utils/winston.util';
import MediaModel from '../models/media.model';
import FileModel from '../models/file.model';
import FolderModel from '../models/folder.model';
import { Response } from 'express';
import MediaData from "../../../seeder/media.seeder";
import FileData from "../../../seeder/file.seeder";
import FolderData from "../../../seeder/folder.seeder";
import mongoose from "mongoose";
import { PaginationOptionsT } from "../../../utils/pagination.interface";
import FolderCatalogModel from "../models/folderCatalog.model";
import FolderCatalogData from "../../../seeder/folderCatalog.seeder";
import { createSportCategoryLibrary, getPrivateSportCategoryLibrary } from "../../sport/services";
import { emptyFolderCreateInput } from "../inputs";

export const seederSaveFolderData = async (res: Response): Promise<void> => {
  try {
    // Seed media
    const mediaCount = await MediaModel.countDocuments();
    if (mediaCount === 0) {
      await MediaModel.create(MediaData);
    }

    // Seed files
    const filesCount = await FileModel.countDocuments();
    if (filesCount === 0) {
      await FileModel.create(FileData);
    }

    // Seed folders
    const foldersCount = await FolderModel.countDocuments();
    if (foldersCount === 0) {
      await FolderModel.create(FolderData);
    }

    // Seed folder category
    const foldersCatalogCount = await FolderCatalogModel.countDocuments();
    if (foldersCatalogCount === 0) {
      await FolderCatalogModel.create(FolderCatalogData);
    }
  } catch (error) {
    logger.error(error);
  }
};

export const getFoldersCatalogBySportCategory = async (sportCategoryId: string) => {
  try {
    return await FolderCatalogModel.find({
      sportSubcategoryId: new mongoose.Types.ObjectId(sportCategoryId),
    }).sort({ position: 1 }).select('_id name sportSubcategoryId position').lean();
  } catch (error) {
    console.error(error);
    return null
  }
}

export const getFoldersBySportCategoryLibrary = async (sportCategoryId: string, pagination: PaginationOptionsT) => {
  const filter = {
    sportSubcategoryId: new mongoose.Types.ObjectId(sportCategoryId)
  };
  const skipData = pagination.pageSize * (pagination.pageNumber - 1);

  try {
    const folders = await FolderModel.aggregate([
      {
        $match: filter,
      },
      {
        $lookup: {
          from: 'profiles',
          localField: 'createdBy',
          foreignField: '_id',
          as: 'createdByProfile',
        },
      },
      {
        $addFields: {
          createdByUser: {
            name: { $ifNull: [{ $arrayElemAt: ['$createdByProfile.name', 0] }, null] },
            photo: { $ifNull: [{ $arrayElemAt: ['$createdByProfile.profileImage', 0] }, null] },
          }
        },
      },
      {
        $lookup: {
          from: 'files',
          localField: 'featuredFileId',
          foreignField: '_id',
          as: 'featFile',
        },
      },
      {
        $lookup: {
          from: 'sportcategorytags',
          localField: 'featFile.tags',
          foreignField: '_id',
          as: 'featuredFile.tags',
        },
      },
      {
        $lookup: {
          from: 'media',
          localField: 'featFile.media.id',
          foreignField: '_id',
          as: 'featuredMedia',
        },
      },
      {
        $addFields: {
          featuredFile: {
            _id: { $ifNull: [{ $arrayElemAt: ['$featFile._id', 0] }, null] },
            name: { $ifNull: [{ $arrayElemAt: ['$featFile.name', 0] }, null] },
            creatorComments: { $ifNull: [{ $arrayElemAt: ['$featFile.creatorComments', 0] }, null] },
            level: { $ifNull: [{ $arrayElemAt: ['$featFile.level', 0] }, null] },
            tags: {
              $map: {
                input: '$featuredFile.tags',
                as: 'tag',
                in: '$$tag.title',
              }
            },
            media: {
              $map: {
                input: {$arrayElemAt: ['$featFile.media', 0]},
                as: "mediaItem",
                in: {
                  $mergeObjects: [
                    {
                      position: "$$mediaItem.position"
                    },
                    {
                      media: {
                        $arrayElemAt: [
                          {
                            $filter: {
                              input: '$featuredMedia',
                              as: 'mediaDoc',
                              cond: { $eq: ['$$mediaDoc._id', '$$mediaItem.id'] }
                            },
                          }, 0
                        ],
                      }
                    }
                  ],
                }
              }
            },
            durationTime: { $ifNull: [{ $arrayElemAt: ['$featFile.durationTime', 0] }, null] },
            equipment: { $ifNull: [{ $arrayElemAt: ['$featFile.equipment', 0] }, null] },
            description : { $ifNull: [{ $arrayElemAt: ['$featFile.description', 0] }, null] },
            setupContent: { $ifNull: [{ $arrayElemAt: ['$featFile.setupContent', 0] }, null] },
            expectationsContent: { $ifNull: [{ $arrayElemAt: ['$featFile.expectationsContent', 0] }, null] },
            makeItHarderContent: { $ifNull: [{ $arrayElemAt: ['$featFile.makeItHarderContent', 0] }, null] },
            makeItEasierContent: { $ifNull: [{ $arrayElemAt: ['$featFile.makeItEasierContent', 0] }, null] },
            coachComments: { $ifNull: [{ $arrayElemAt: ['$featFile.coachComments', 0] }, null] },
          }
        },
      },
      {
        $lookup: {
          from: 'files',
          let: { folderId: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: ['$folderId', '$$folderId'],
                },
              },
            },
            {
              $group: {
                _id: '$sectionId',
                count: { $sum: 1 }, // Count the number of files in each section
              },
            },
            {
              $lookup: {
                from: 'foldersections',
                localField: '_id',
                foreignField: '_id',
                as: 'sectionDetails',
              },
            },
            {
              $addFields: {
                sectionName: { $ifNull: [{ $arrayElemAt: ['$sectionDetails.name', 0] }, null] },
                sectionIcon: { $ifNull: [{ $arrayElemAt: ['$sectionDetails.icon', 0] }, null] },
              },
            },
            {
              $project: {
                sectionName: 1,
                sectionIcon: 1,
                count: 1, // Include the count of files
              },
            },
          ],
          as: 'sections'
        },
      },
      {
        $lookup: {
          from: 'sportcategories',
          localField: 'sportSubcategoryId',
          foreignField: '_id',
          as: 'category',
        },
      },
      {
        $addFields: {  // Add temporal field to identify if the folder is pinned
          pinned: {
            $cond: { if: { $eq: [ '$_id', { $arrayElemAt: ['$category.pinnedFolderId', 0] } ] }, then: true, else: false }
          }
        },
      },
      {
        $sort: { pinned: -1, libraryPosition: 1 }, // Sort folders by pinned and position
      },
      {
        $project: {
          _id: 1,
          name: 1,
          description: 1,
          createdByUser: 1,
          featuredFile: 1,
          pinned: 1,
          libraryPosition: 1,
          sections: 1, // Include the sections array
        },
      },
      {
        $skip: skipData,
      },
      {
        $limit: pagination.pageSize,
      },
    ]);

    const totalRecords = await FolderModel.countDocuments(filter);

    return {
      totalRecords,
      totalPages: Math.ceil(totalRecords / pagination.pageSize),
      currentPage: pagination.pageNumber,
      folders,
    }
  } catch (error) {
    console.error(error);
    return null
  }
}

export const getFolderById = async (folderId: string) => {
  const filter = {
    _id: new mongoose.Types.ObjectId(folderId)
  };

  try {
    const folder = await FolderModel.aggregate([
      {
        $match: filter,
      },
      {
        $lookup: {
          from: 'profiles',
          localField: 'createdBy',
          foreignField: '_id',
          as: 'createdByProfile',
        },
      },
      {
        $addFields: {
          createdByUser: {
            name: { $ifNull: [{ $arrayElemAt: ['$createdByProfile.name', 0] }, null] },
            photo: { $ifNull: [{ $arrayElemAt: ['$createdByProfile.profileImage', 0] }, null] },
          }
        },
      },
      {
        $lookup: {
          from: 'files',
          localField: 'featuredFileId',
          foreignField: '_id',
          as: 'featFile',
        },
      },
      {
        $lookup: {
          from: 'sportcategorytags',
          localField: 'featFile.tags',
          foreignField: '_id',
          as: 'tags',
        },
      },
      {
        $lookup: {
          from: 'media',
          localField: 'featFile.media.id',
          foreignField: '_id',
          as: 'featuredMedia',
        },
      },
      {
        $addFields: {
          featuredFile: {
            _id: { $ifNull: [{ $arrayElemAt: ['$featFile._id', 0] }, null] },
            name: { $ifNull: [{ $arrayElemAt: ['$featFile.name', 0] }, null] },
            creatorComments: { $ifNull: [{ $arrayElemAt: ['$featFile.creatorComments', 0] }, null] },
            level: { $ifNull: [{ $arrayElemAt: ['$featFile.level', 0] }, null] },
            tags: {
              $map: {
                input: '$tags',
                as: 'tag',
                in: '$$tag.title',
              }
            },
            media: {
              $map: {
                input: {$arrayElemAt: ['$featFile.media', 0]},
                as: "mediaItem",
                in: {
                  $mergeObjects: [
                    {
                      position: "$$mediaItem.position"
                    },
                    {
                      media: {
                        $arrayElemAt: [
                          {
                            $filter: {
                              input: '$featuredMedia',
                              as: 'mediaDoc',
                              cond: { $eq: ['$$mediaDoc._id', '$$mediaItem.id'] }
                            },
                          }, 0
                        ],
                      }
                    }
                  ],
                }
              }
            },
            durationTime: { $ifNull: [{ $arrayElemAt: ['$featFile.durationTime', 0] }, null] },
            equipment: { $ifNull: [{ $arrayElemAt: ['$featFile.equipment', 0] }, null] },
            description : { $ifNull: [{ $arrayElemAt: ['$featFile.description', 0] }, null] },
            setupContent: { $ifNull: [{ $arrayElemAt: ['$featFile.setupContent', 0] }, null] },
            expectationsContent: { $ifNull: [{ $arrayElemAt: ['$featFile.expectationsContent', 0] }, null] },
            makeItHarderContent: { $ifNull: [{ $arrayElemAt: ['$featFile.makeItHarderContent', 0] }, null] },
            makeItEasierContent: { $ifNull: [{ $arrayElemAt: ['$featFile.makeItEasierContent', 0] }, null] },
            coachComments: { $ifNull: [{ $arrayElemAt: ['$featFile.coachComments', 0] }, null] },
          }
        },
      },
      {
        $lookup: {
          from: 'files',
          localField: '_id',
          foreignField: 'folderId',
          pipeline: [
            {
              $group: {
                _id: '$sectionId'
              }
            }
          ],
          as: 'fileSections',
        }
      },
      {
        $lookup: {
          from: 'foldersections',
          let: { folderId: '$_id', sectionIds: { $map: { input: '$fileSections', as: 'section', in: '$$section._id' } } },
          pipeline: [
            {
              $match: {
                $expr: {
                  $in: ['$_id', '$$sectionIds'],
                },
              },
            },
            {
              $lookup: {
                from: 'files',
                let: { folderId: '$$folderId', sectionId: '$_id'},
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          { $eq: ['$sectionId', '$$sectionId'] },
                          { $eq: ['$folderId', '$$folderId'] }
                        ]
                      },
                    },
                  },
                  {
                    $lookup: {
                      from: 'sportcategorytags',
                      localField: 'tags',
                      foreignField: '_id',
                      as: 'fileTags',
                    },
                  },
                  {
                    $lookup: { // Fetch media records
                      from: 'media',
                      localField: 'media.id',
                      foreignField: '_id',
                      as: 'mediaDocuments',
                    },
                  },
                  {
                    $project: {
                      name: 1,
                      creatorComments: 1,
                      level: 1,
                      tags: {
                        $map: {
                          input: '$fileTags',
                          as: 'tag',
                          in: '$$tag.title',
                        }
                      },
                      durationTime: 1,
                      equipment: 1,
                      description: 1,
                      setupContent: 1,
                      expectationsContent: 1,
                      makeItHarderContent: 1,
                      makeItEasierContent: 1,
                      coachComments: 1,
                      createdByUser: 1,
                      media: {
                        $map: {
                          input: "$media",
                          as: "mediaItem",
                          in: {
                            $mergeObjects: [ // Include the actual "Media" document in the media array. Originally it only has the media ID (media.id)
                              {
                                position: "$$mediaItem.position"
                              },
                              {
                                media: {
                                  $arrayElemAt: [
                                    {
                                      $filter: {
                                        input: '$mediaDocuments',
                                        as: 'mediaDoc',
                                        cond: { $eq: ['$$mediaDoc._id', '$$mediaItem.id'] }
                                      },
                                    }, 0
                                  ],
                                }
                              }
                            ],
                          }
                        }
                      },
                      sectionPosition: 1
                    }
                  }
                ],
                as: 'files',
              },
            },
            {
              $addFields: {
                sectionFiles: 'files'
              },
            },
            {
              $project: {
                _id: 0,
                sectionId: '$_id',
                name: 1,
                icon: 1,
                description: 1,
                files: {
                  "$sortArray": { // Order files by position
                    "input": "$files",
                    "sortBy": {
                      "sectionPosition": 1
                    }
                  }
                }
              }
            }
          ],
          as: 'content',
        }
      },
      {
        $project: {
          name: 1,
          description: 1,
          createdByUser: 1,
          featuredFile: 1,
          content: 1,
        },
      },
    ]).exec();

    if(folder.length === 0)
      throw new Error("Folder not found");

    return {
      folder: folder.pop(),
    }
  } catch (error) {
    console.error(error);
    return null
  }
}

export const createPersonalEmptyFolder = async (input: emptyFolderCreateInput) => {
  try {
    const folderData = input
    folderData.isPublic = false

    // Check if already exist a personal (private) library for incoming sportCategory
    const personalLibrary = await getPrivateSportCategoryLibrary(folderData.sportSubcategoryId, "personal", folderData.createdBy)

    if(personalLibrary) {
      folderData.sportSubcategoryId = personalLibrary?._id

      // Calculate folder position in library
      const maxLibraryPosition = await FolderModel.aggregate([
        {
          $match: {
            sportSubcategoryId: new mongoose.Types.ObjectId(folderData.sportSubcategoryId),
          },
        },
        {
          $group: {
            _id: null,
            maxLibraryPosition: { $max: '$libraryPosition' },
          },
        },
      ]).exec();

      const maxPosition = maxLibraryPosition.pop()
      if(maxPosition) {
        folderData.libraryPosition = (maxPosition.maxLibraryPosition ?? 0) + 1
      } else {
        folderData.libraryPosition = 1
      }
    } else {
      const newSportCategoryLibrary = await createSportCategoryLibrary(folderData.sportSubcategoryId, "personal", folderData.createdBy)
      if(!newSportCategoryLibrary)
        throw new Error("Failed to create sport category library");

      folderData.sportSubcategoryId = newSportCategoryLibrary?._id
      folderData.libraryPosition = 1
    }

    return await new FolderModel(folderData).save();
  } catch (error) {
    console.error(error);
    return null
  }
}

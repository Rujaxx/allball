import mongoose from "mongoose";
import FileModel from "../models/file.model";
import { fileCreateInput, fileUpdateInput } from "../inputs";

export const getPlainFile = async (fileId: string) => {
  try {
    return FileModel.findOne({
      _id: fileId
    }).lean();
  } catch (error) {
    console.error(error);
    return null
  }
}

export const getFileById = async (fileId: string) => {
  const filter = {
    _id: new mongoose.Types.ObjectId(fileId)
  };

  try {
    const file = await FileModel.aggregate([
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
        $lookup: { // Fetch media records
          from: 'media',
          localField: 'media.id',
          foreignField: '_id',
          as: 'mediaDocuments',
        },
      },
      {
        $addFields: {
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
        }
      },
      {
        $lookup: {
          from: 'sportcategorytags',
          localField: 'tags',
          foreignField: '_id',
          as: 'tags',
        },
      },
      {
        $project: {
          name: 1,
          creatorComments: 1,
          level: 1,
          tags: {
            $map: {
              input: '$tags',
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
            "$sortArray": { // Order media by position
              "input": "$media",
              "sortBy": {
                "position": 1
              }
            }
          },
          sectionPosition: 1
        },
      },
    ]).exec();

    if(file.length === 0)
      throw new Error("File not found");

    return {
      file: file.pop(),
    }
  } catch (error) {
    console.error(error);
    return null
  }
}

export const getFileWithLibraryInfo = async (fileId: string) => {
  try {
    const file = await FileModel.aggregate([
      {
        $match: {
          _id: new mongoose.Types.ObjectId(fileId)
        },
      },
      {
        $lookup: {
          from: 'folders',
          localField: 'folderId',
          foreignField: '_id',
          as: 'folderData',
        },
      },
      {
        $addFields: {
          folder: {
            _id: { $ifNull: [{ $arrayElemAt: ['$folderData._id', 0] }, null] },
            name: { $ifNull: [{ $arrayElemAt: ['$folderData.name', 0] }, null] },
            isPublic: { $ifNull: [{ $arrayElemAt: ['$folderData.isPublic', 0] }, null] },
            createdByUser: { $ifNull: [{ $arrayElemAt: ['$folderData.createdByUser', 0] }, null] },
          }
        },
      },
      {
        $lookup: {
          from: 'sportcategories',
          localField: 'folderData.sportSubcategoryId',
          foreignField: '_id',
          as: 'sportCategoryData',
        },
      },
      {
        $addFields: {
          sportSubCategory: {
            _id: { $ifNull: [{ $arrayElemAt: ['$sportCategoryData._id', 0] }, null] },
            name: { $ifNull: [{ $arrayElemAt: ['$sportCategoryData.name', 0] }, null] },
            isPublicLibrary: { $ifNull: [{ $arrayElemAt: ['$sportCategoryData.isPublicLibrary', 0] }, null] },
            organizationId: { $ifNull: [{ $arrayElemAt: ['$sportCategoryData.organizationId', 0] }, null] },
            teamId: { $ifNull: [{ $arrayElemAt: ['$sportCategoryData.teamId', 0] }, null] },
            profileId: { $ifNull: [{ $arrayElemAt: ['$sportCategoryData.profileId', 0] }, null] },
            sportId: { $ifNull: [{ $arrayElemAt: ['$sportCategoryData.sportId', 0] }, null] },
            createdByUser: { $ifNull: [{ $arrayElemAt: ['$sportCategoryData.createdByUser', 0] }, null] },
          }
        },
      },
      {
        $project: {
          name: 1,
          createdBy: 1,
          folder: 1,
          sportSubCategory: 1
        },
      },
    ]).exec();

    if(file.length === 0)
      throw new Error("File not found");

    return file.pop()

  } catch (error) {
    console.error(error);
    return null
  }
}

export const updateFile = async (fileId: string, input: fileUpdateInput) => {
  try {
    const updatedData = input

    const updatedFile = await FileModel.findByIdAndUpdate(
      fileId,
      {
        $set: updatedData,
      },
      {
        new: true,
        runValidators: true,
      }
    ).lean();

    return updatedFile;
  } catch (error) {
    console.error(error);
    return null
  }
}

export const createFile = async (input: fileCreateInput) => {
  try {
    const fileData = input

    // Calculate file position in selected folder section
    const maxSectionPosition = await FileModel.aggregate([
      {
        $match: {
          folderId: new mongoose.Types.ObjectId(input.folderId),
          sectionId: new mongoose.Types.ObjectId(input.sectionId),
        },
      },
      {
        $group: {
          _id: null,
          maxSectionPosition: { $max: '$sectionPosition' },
        },
      },
    ]).exec();

    const maxPosition = maxSectionPosition.pop()
    if(maxPosition) {
      fileData.sectionPosition = (maxPosition.maxSectionPosition ?? 0) + 1
    } else {
      fileData.sectionPosition = 1
    }

    return await new FileModel(fileData).save();
  } catch (error) {
    console.error(error);
    return null
  }
}

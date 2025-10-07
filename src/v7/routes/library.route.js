const express = require("express");
const router = express.Router();
const libraryController = require("../modules/library/library.controller");
const { authenticated } = require("../middlewares/authenticated.middleware");
const { getLibrarySportSubcategoriesValidation } = require("../validationSchema/sportCategory-schema");
const { getFoldersByLibraryCategoryValidation, createEmptyFolderInputValidation } = require("../validationSchema/folder-schema");
const { updateFileInputValidation, createFileInputValidation } = require("../validationSchema/file-schema");

router.post(
  "/addContent",
  authenticated,
  libraryController.addContentToLibrary
);

router.get(
  "/getPublicContent",
  authenticated,
  libraryController.getPublicContentByType
);

router.put(
  "/addLibraryContentToTeams",
  authenticated,
  libraryController.addLibraryContentToTeams
);

router.get("/getContentById", authenticated, libraryController.getContentById);

router.get(
  "/getMyteamsContent",
  authenticated,
  libraryController.getMyteamsContentByType
);

router.get("/getMyContent", authenticated, libraryController.getMyContent);

router.put("/editContent", authenticated, libraryController.editContent);

router.put("/removeContent", authenticated, libraryController.removeContent);

router.get("/getTeams", authenticated, libraryController.getTeams);

router.get(
  "/viewAllForLibrary",
  authenticated,
  libraryController.viewAllForLibrary
);

router.put(
  "/addTeamsContent",
  authenticated,
  libraryController.addTeamsContent
);

router.get(
  "/sportSubcategories",
  authenticated,
  getLibrarySportSubcategoriesValidation,
  libraryController.getLibraryDataGropedByCategory
);

router.get(
  "/sportSubcategory/folders",
  authenticated,
  getFoldersByLibraryCategoryValidation,
  libraryController.getLibraryFolders
)

router.get(
  "/sportSubcategory/folder/:folderId",
  authenticated,
  libraryController.getFolder
)

router.get(
  "/file/:fileId",
  authenticated,
  libraryController.getFile
)

router.get(
  "/folderCatalog",
  authenticated,
  libraryController.getFoldersCatalog
)

router.post(
  "/createEmptyFolder",
  authenticated,
  createEmptyFolderInputValidation,
  libraryController.createEmptyFolder
)

router.post(
  "/createFile",
  authenticated,
  createFileInputValidation,
  libraryController.createFileOverview
)

router.put(
  "/updateFile/:fileId",
  authenticated,
  updateFileInputValidation,
  libraryController.updateFile
)

router.get(
  "/uploadContentFlowData",
  authenticated,
  libraryController.getUploadContentFlowData
)

module.exports = router;

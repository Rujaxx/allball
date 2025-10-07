interface fileUpdateInput {
  id: string,
  name?: string,
  level?: string,
  sectionPosition?: number,
  durationTime?: number,
  description?: string,
  creatorComments?: string,
  setupContent?: string,
  expectationsContent?: string,
  makeItHarderContent?: string,
  makeItEasierContent?: string,
  coachComments?: string,
}

interface fileCreateInput {
  folderId: string,
  name: string,
  level: string,
  sectionId: string,
  sectionPosition?: number,
  tags: string[],
  equipment?: string[],
  durationTime: number,
  description?: string,
  creatorComments?: string,
  setupContent?: string,
  expectationsContent?: string,
  makeItHarderContent?: string,
  makeItEasierContent?: string,
  coachComments?: string,
  createdBy: string
}

export type {fileCreateInput, fileUpdateInput}
export const LibraryResourceLevelEnum = Object.freeze({
  level1: '1',
  level2: '2',
  level3: '3',
  level4: '4',
  level5: '5',
  levelMulti: 'MULTI',
} as const);

// Type for the enum values
export type LibraryResourceLevelT = keyof typeof LibraryResourceLevelEnum;
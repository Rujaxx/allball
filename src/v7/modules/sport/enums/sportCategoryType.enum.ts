export const SportCategoryTypeEnum = Object.freeze({
  play: 'PLAY',
  skill: 'SKILL',
} as const);

// Type for the enum values
export type SportCategoryTypeT = keyof typeof SportCategoryTypeEnum;
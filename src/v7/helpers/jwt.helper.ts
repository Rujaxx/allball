import jwt from "jsonwebtoken";
import jwtConfig from "../config/jwt.config";
export const generateJwt = async (payload: string | object) => {
  const options:object = {
    expiresIn: `${jwtConfig.JWT_EXPIRE_TIME}${jwtConfig.JWT_EXPIRE_TIME_UNIT}`,
  }
  return jwt.sign(payload, process.env.JWT_SECRET as string, options);
};

export const verifyToken = async (token: string, refreshToken = false) => {
  if (refreshToken) {
    return jwt.verify(token, process.env.JWT_REFRESH_TOKEN_SECRET as string);
  }

  return jwt.verify(token, process.env.JWT_SECRET as string);
};

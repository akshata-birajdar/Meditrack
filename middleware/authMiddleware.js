const jwt = require("jsonwebtoken");
const User = require("../models/user");

const createError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const getTokenFromHeader = (headerValue) => {
  if (!headerValue || typeof headerValue !== "string") {
    return null;
  }

  const [scheme, token] = headerValue.split(" ");
  if (scheme !== "Bearer" || !token) {
    return null;
  }

  return token;
};

exports.authenticateUser = async (req, res, next) => {
  try {
    if (!process.env.JWT_SECRET) {
      return next(createError(500, "JWT secret is not configured."));
    }

    const token = getTokenFromHeader(req.headers.authorization);
    if (!token) {
      return next(createError(401, "Unauthorized: token is missing or invalid."));
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id);

    if (!user) {
      return next(createError(401, "Unauthorized: user not found."));
    }

    req.user = user;
    return next();
  } catch (error) {
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") {
      return next(createError(401, "Unauthorized: token is invalid or expired."));
    }
    return next(error);
  }
};

exports.requirePharmacy = (req, res, next) => {
  if (!req.user || req.user.role !== "pharmacy") {
    return next(createError(403, "Forbidden: pharmacy access required."));
  }
  return next();
};

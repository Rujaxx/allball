const Joi = require("joi");
const { sendResponse } = require("../helpers/requestHandler.helper");
// const { uniqueEmail } = require("./rules");
const { uniquePhone } = require("./rules");
const { validate: uuidValidate } = require("uuid");
const UserModel = require("../modules/userAuth/user.model");
const validateMongoObjectId = require("./rules/validateMongoObjectId.rule");

const loginValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      email: Joi.string().email().required().messages({
        "string.empty": "Please add an email.",
        "string.email": "Please add an valid email.",
      }),
      password: Joi.string(),
      loginType: Joi.string().required(),
      facebookId: Joi.string(),
      appleId: Joi.string(),
      twitterId: Joi.string(),
      googleId: Joi.string(),
    }).options({ allowUnknown: true });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const registerValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      firstName: Joi.string().max(50),
      lastName: Joi.string().max(50),
      email: Joi.string().email().required().messages({
        "string.empty": "Please add an email.",
        "string.email": "Please add an valid email.",
      }),
      phone: Joi.string()
        .pattern(/^\+(\d{2}|\d{1}|\d{3})?\d{10}$/)
        .allow("")
        .messages({
          "string.pattern.base": "Invalid phone number.",
        }),
      phoneVerified: Joi.boolean(),
      role: Joi.string(),
      address: Joi.string().allow(""),
      city: Joi.string().allow(""),
      state: Joi.string().allow(""),
      zip: Joi.string().allow(""),
      password: Joi.string()
        .required()
        .pattern(/^(?=.*\d)(?=.*[!@#$%^&*])(?=.*[a-z])(?=.*[A-Z]).{6,20}$/)
        .messages({
          "string.pattern.base":
            "Password should have atleast one lower case, one uppercase, one special character, one numeric character.",
        }),
      repeat_password: Joi.any()
        .valid(Joi.ref("password"))
        .required()
        .messages({
          "any.only": "Password must match.",
        }),
      gender: Joi.string().allow(""),
      profileImage: Joi.string().optional().allow("").allow("null"),
      birthdate: Joi.date().allow(""),
    }).options({ allowUnknown: true });
    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    if (value.role === "admin") {
      return sendResponse(
        res,
        false,
        422,
        "Admin registration is not allowed."
      );
    }
    let result = await UserModel.countDocuments({
      email: req.body.email,
      role: req.body.role,
      isDelete: false,
    });
    let validateValue = result > 0 ? false : true;
    if (!validateValue) {
      return sendResponse(
        res,
        false,
        422,
        "Email already exists. Please try with different."
      );
    }

    if (value.phone != "" && value.phone) {
      if (!(await uniquePhone(value.phone))) {
        return sendResponse(
          res,
          false,
          422,
          "This phone number is already registered. Please login to continue."
        );
      }
    }
    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const registerMobileValidation = async (req, res, next) => {
  try {
    const pattern = /^[a-zA-Z0-9 ]{3,25}$/;
    const schema = Joi.object({
      firstName: Joi.string().max(50).pattern(pattern).messages({
        "string.pattern.base": "Please enter an valid first name.",
      }),
      lastName: Joi.string().max(50),
      email: Joi.string().email().allow(""),
      zip: Joi.string().allow(""),
      phone: Joi.string()
        .required()
        .pattern(/^\+(\d{2}|\d{1}|\d{3})?\d{10}$/)
        .messages({
          "string.pattern.base": "Invalid phone number.",
        }),
    }).options({ allowUnknown: true });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // comment email should not be unique as per the client requirements

    //   if(value.email != "" && value.email){
    //   if (!(await uniqueEmail(value.email))) {
    //     return sendResponse(
    //       res,
    //       false,
    //       422,
    //       "Email already exists. Please try with different."
    //     );
    //   }
    // }

    if (!(await uniquePhone(value.phone))) {
      return sendResponse(
        res,
        false,
        422,
        "This phone number is already registered. Please login to continue."
      );
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const refreshTokenValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      token: Joi.string().required(),
    });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    if (!uuidValidate(value.token)) {
      return sendResponse(res, false, 422, "Invalid token.");
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const changePasswordValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      oldPassword: Joi.string().required(),
      newPassword: Joi.string()
        .required()
        .min(6)
        .pattern(/^(?=.*\d)(?=.*[!@#$%^&*])(?=.*[a-z])(?=.*[A-Z]).{6,20}$/)
        .messages({
          "string.pattern.base":
            "Password should have atleast one lower case, one uppercase, one special character, one numeric character.",
        }),
      repeat_password: Joi.any()
        .valid(Joi.ref("newPassword"))
        .required()
        .messages({
          "any.only": "Password must match.",
        }),
    });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const forgotPasswordValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      email: Joi.string().email().required(),
    });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const resetPasswordValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      token: Joi.string().required(),
      newPassword: Joi.string()
        .required()
        .min(6)
        .pattern(/^(?=.*\d)(?=.*[!@#$%^&*])(?=.*[a-z])(?=.*[A-Z]).{6,20}$/)
        .messages({
          "string.pattern.base":
            "Password should have atleast one lower case, one uppercase, one special character, one numeric character.",
        }),
      repeat_password: Joi.any()
        .valid(Joi.ref("newPassword"))
        .required()
        .messages({
          "any.only": "Password must match",
        }),
    });

    const check = req.body;
    check.token = req.params.token;
    const { value, error } = schema.validate(check);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const phoneValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      phone: Joi.string()
        .required()
        .pattern(/^\+(\d{2}|\d{1}|\d{3})?\d{10}$/)
        .messages({
          "string.pattern.base": "Invalid phone number.",
        }),
    });
    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }
    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const confirmPhoneValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      phone: Joi.string()
        .required()
        .pattern(/^\+(\d{2}|\d{1}|\d{3})?\d{10}$/)
        .messages({
          "string.pattern.base": "Invalid phone number.",
        }),
      otp: Joi.string().min(6).required(),
    }).options({ allowUnknown: true });
    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }
    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const updateValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      firstName: Joi.string().max(50).allow(""),
      lastName: Joi.string().max(50).allow(""),
      email: Joi.string().email().allow(""),
      phone: Joi.string()
        .pattern(/^\+(\d{2}|\d{1}|\d{3})?\d{10}$/)
        .allow("")
        .messages({
          "string.pattern.base": "Invalid phone number.",
        }),
      phoneVerified: Joi.boolean(),
      role: Joi.string().allow(""),
      address: Joi.string().allow(""),
      city: Joi.string().allow(""),
      state: Joi.string().allow(""),
      zip: Joi.string().allow(""),
      gender: Joi.string().allow(""),
      profileImage: Joi.string().optional().allow("").allow("null"),
      birthdate: Joi.date().allow(""),
    }).options({ allowUnknown: true });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    if (value.role === "admin") {
      return sendResponse(
        res,
        false,
        422,
        "Admin registration is not allowed."
      );
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};
const newProfileValidation = async (req, res, next) => {
  try {
    const pattern = /^[a-zA-Z0-9 ]{1,25}$/;

    const schema = Joi.object({
      firstName: Joi.string()
        .max(50)
        .pattern(pattern)
        .messages({
          "string.pattern.base": "Please enter an valid first name.",
        })
        .required(),
      lastName: Joi.string().max(50).pattern(pattern).messages({
        "string.pattern.base": "Please enter an valid last name.",
      }),
      email: Joi.string().email().allow(""),
      profileImage: Joi.string().allow(""),
      zip: Joi.string().allow(""),
    }).options({ allowUnknown: true });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const addProfileUsingPhoneValidation = async (req, res, next) => {
  try {
    const pattern = /^[a-zA-Z0-9 ]{1,25}$/;

    const schema = Joi.object({
      firstName: Joi.string()
        .max(50)
        .pattern(pattern)
        .messages({
          "string.pattern.base": "Please enter an valid first name.",
        })
        .required(),
      lastName: Joi.string().max(50).pattern(pattern).messages({
        "string.pattern.base": "Please enter an valid last name.",
      }),
      phone: Joi.string()
        .pattern(/^\+(\d{2}|\d{1}|\d{3})?\d{10}$/)
        .allow("")
        .messages({
          "string.pattern.base": "Invalid phone number.",
        }),
      email: Joi.string().email().allow(""),
      profileImage: Joi.string().allow(""),
      zip: Joi.string().allow(""),
    }).options({ allowUnknown: true });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const saveUserPermissionValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      firstName: Joi.string().max(50),
      lastName: Joi.string().max(50),
      email: Joi.string().email().required(),
      // password: Joi.string()
      //   .required()
      //   .pattern(/^(?=.*\d)(?=.*[!@#$%^&*.])(?=.*[a-z])(?=.*[A-Z]).{6,20}$/)
      //   .messages({
      //     "string.pattern.base":
      //       "Password should have atleast one lower case, one uppercase, one special character, one numeric character.",
      //   }),
    }).options({ allowUnknown: true });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // let result = await UserModel.countDocuments({
    //   email: req.body.email,
    //   role: "programStaff",
    //   isDelete: false,
    // });
    // let validateValue = result > 0 ? false : true;
    // if (!validateValue) {
    //   return sendResponse(
    //     res,
    //     false,
    //     422,
    //     "Email already exists. User already added by a program manager."
    //   );
    // }
    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const sendSmsToGuardianValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      childPhone: Joi.string()
        .pattern(/^\+(\d{2}|\d{1}|\d{3})?\d{10}$/)
        .messages({
          "string.pattern.base": "Invalid phone number.",
        }),
      guardianPhone: Joi.string()
        .pattern(/^\+(\d{2}|\d{1}|\d{3})?\d{10}$/)
        .messages({
          "string.pattern.base": "Invalid phone number.",
        }),
    }).options({ allowUnknown: true });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }
    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const updateAuthoriseForUserValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      childId: Joi.string(),
      childName: Joi.string().allow(""),
    });
    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }
    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const addMobileAdminValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      phone: Joi.string().required(),
      organizationId: Joi.string().required(),
      firstName: Joi.string().required(),
      lastName: Joi.string().required(),
    }).options({ allowUnknown: true });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const deleteMobileAdminValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      id: Joi.string().required(),
    });

    await validateMongoObjectId(req.params.id);
    const { value, error } = schema.validate(req.params);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const updateUserPreferencesValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      phone: Joi.string()
        .required()
        .pattern(/^\+(\d{2}|\d{1}|\d{3})?\d{10}$/)
        .messages({
          "string.pattern.base": "Invalid phone number.",
        }),
      scheduledGameUpdates: Joi.boolean(),
    });
    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }
    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = {
  loginValidation,
  updateValidation,
  registerValidation,
  refreshTokenValidation,
  changePasswordValidation,
  resetPasswordValidation,
  forgotPasswordValidation,
  phoneValidation,
  confirmPhoneValidation,
  saveUserPermissionValidation,
  newProfileValidation,
  registerMobileValidation,
  sendSmsToGuardianValidation,
  addProfileUsingPhoneValidation,
  updateAuthoriseForUserValidation,
  addMobileAdminValidation,
  deleteMobileAdminValidation,
  updateUserPreferencesValidation,
};

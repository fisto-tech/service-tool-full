const User = require('../models/user.model');
const jwt = require('jsonwebtoken');

const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: '30d',
  });
};

const registerUser = async (userData) => {
  const { name, email, password } = userData;

  const userExists = await User.findOne({ $or: [{ email: userData.email }, { userId: userData.userId }] });

  if (userExists) {
    throw new Error('User already exists');
  }

  const user = await User.create(userData);

  if (user) {
    return {
      _id: user._id,
      name: user.name,
      userId: user.userId,
      email: user.email,
      phoneNumber: user.phoneNumber,
      dob: user.dob,
      gender: user.gender,
      role: user.role,
      department: user.department,
      designation: user.designation,
      ctc: user.ctc,
      dateOfJoining: user.dateOfJoining,
      workingStatus: user.workingStatus,
      profilePicture: user.profilePicture,
      token: generateToken(user._id),
    };
  } else {
    throw new Error('Invalid user data');
  }
};

const loginUser = async (emailOrUserId, password) => {
  const user = await User.findOne({ 
    $or: [
      { email: emailOrUserId }, 
      { userId: emailOrUserId }
    ] 
  });

  if (user && (await user.matchPassword(password))) {
    return {
      _id: user._id,
      name: user.name,
      userId: user.userId,
      email: user.email,
      phoneNumber: user.phoneNumber,
      dob: user.dob,
      gender: user.gender,
      role: user.role,
      department: user.department,
      designation: user.designation,
      ctc: user.ctc,
      dateOfJoining: user.dateOfJoining,
      workingStatus: user.workingStatus,
      profilePicture: user.profilePicture,
      token: generateToken(user._id),
    };
  } else {
    throw new Error('Invalid credentials');
  }
};

const getUsers = async () => {
  return await User.find({}).select('-password');
};

module.exports = {
  registerUser,
  loginUser,
  getUsers,
};

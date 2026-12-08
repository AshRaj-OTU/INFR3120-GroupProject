// Import Mongoose to work with MongoDB
var mongoose = require('mongoose');

// Define the structure of a user account
var userSchema = new mongoose.Schema({
  // Store the user's name and remove extra spaces
  name: {
    type: String,
    required: true,
    trim: true
  },
  // Store a unique email address in lowercase
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  // Store the hashed password generated during registration
  password: {
    type: String,
    required: true
  }
});

// Create and export the User model for other files to use
module.exports = mongoose.model('User', userSchema);
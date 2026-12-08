// Import packages and the User model
var express = require('express');
var router = express.Router();
var bcrypt = require('bcrypt');
var passport = require('../config/passport');
var User = require('../models/user');

// Display registration page
router.get('/register', function(req, res) {
  res.render('register', {
    title: 'Register',
    error: null
  });
});

// Register a new user
router.post('/register', async function(req, res, next) {
  try {
    // Get the information entered in the registration form
    var name = String(req.body.name || '').trim();
    var email = String(req.body.email || '').trim().toLowerCase();
    var password = String(req.body.password || '');

    // Validate the name, email and password length
    if (!name || !email.includes('@') || password.length < 8 ||
        Buffer.byteLength(password, 'utf8') > 72) {
      return res.render('register', {
        title: 'Register',
        error: 'Enter valid information and a password of at least 8 characters (maximum 72 bytes).'
      });
    }

    // Check if the email is already registered in MongoDB
    var existingUser = await User.findOne({ email: email });

    // Prevent users from registering with an existing email
    if (existingUser) {
      return res.render('register', {
        title: 'Register',
        error: 'Email is already registered.'
      });
    }

    // Hash the password using bcrypt with a cost factor of 10
    var hashedPassword = await bcrypt.hash(password, 10);

    // Save the new user and hashed password in MongoDB
    await User.create({
      name: name,
      email: email,
      password: hashedPassword
    });

    // Redirect the user to login after successful registration
    res.redirect('/login');
  } catch (err) {
    // Handle duplicate email errors from MongoDB
    if (err.code === 11000) {
      return res.render('register', {
        title: 'Register',
        error: 'Email is already registered.'
      });
    }

    // Pass other errors to the Express error handler
    next(err);
  }
});

// Display login page
router.get('/login', function(req, res) {
  // Display an error message if the previous login failed
  res.render('login', {
    title: 'Login',
    error: req.query.error ? 'Invalid email or password.' : null
  });
});

// Authenticate user using Passport Local Strategy
// Redirect to the home page if successful or login page if unsuccessful
router.post('/login', passport.authenticate('local', {
  successRedirect: '/',
  failureRedirect: '/login?error=1'
}));

// Log out the user
router.post('/logout', function(req, res, next) {
  // Remove the user's Passport authentication
  req.logout(function(err) {
    if (err) {
      return next(err);
    }

    // Destroy the user's login session
    req.session.destroy(function(err) {
      if (err) {
        return next(err);
      }

      // Remove the session cookie and return to the home page
      res.clearCookie('connect.sid');
      res.redirect('/');
    });
  });
});

// Export the authentication routes for use in app.js
module.exports = router;
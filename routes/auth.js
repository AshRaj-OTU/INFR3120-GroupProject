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
    var name = String(req.body.name || '').trim();
    var email = String(req.body.email || '').trim().toLowerCase();
    var password = String(req.body.password || '');

    if (!name || !email.includes('@') || password.length < 8 ||
        Buffer.byteLength(password, 'utf8') > 72) {
      return res.render('register', {
        title: 'Register',
        error: 'Enter valid information and a password of at least 8 characters (maximum 72 bytes).'
      });
    }

    var existingUser = await User.findOne({ email: email });

    if (existingUser) {
      return res.render('register', {
        title: 'Register',
        error: 'Email is already registered.'
      });
    }

    var hashedPassword = await bcrypt.hash(password, 10);

    await User.create({
      name: name,
      email: email,
      password: hashedPassword
    });

    res.redirect('/login');
  } catch (err) {
    if (err.code === 11000) {
      return res.render('register', {
        title: 'Register',
        error: 'Email is already registered.'
      });
    }

    next(err);
  }
});

// Display login page
router.get('/login', function(req, res) {
  res.render('login', {
    title: 'Login',
    error: req.query.error ? 'Invalid email or password.' : null
  });
});

// Authenticate user
router.post('/login', passport.authenticate('local', {
  successRedirect: '/',
  failureRedirect: '/login?error=1'
}));

// Log out the user
router.post('/logout', function(req, res, next) {
  req.logout(function(err) {
    if (err) {
      return next(err);
    }

    req.session.destroy(function(err) {
      if (err) {
        return next(err);
      }

      res.clearCookie('connect.sid');
      res.redirect('/');
    });
  });
});

module.exports = router;
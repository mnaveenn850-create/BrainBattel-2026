const express = require("express");

const router = express.Router();

const authController = require("../controllers/authController");

// Admin login route
router.post("/login", authController.adminLogin);

module.exports = router;
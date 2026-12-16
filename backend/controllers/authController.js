const db = require("../config/db");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

// Admin Login
exports.adminLogin = async (req, res) => {

    try {

        const body = req.body || {};
        const username = typeof body.username === "string"
            ? body.username.trim()
            : "";
        const password = typeof body.password === "string"
            ? body.password
            : "";

        // Validate input
        if (!username || !password) {
            return res.status(400).json({
                success: false,
                message: "Username and password are required."
            });
        }

        // Find admin in MySQL
        const [admins] = await db.query(
            "SELECT * FROM admins WHERE username = ?",
            [username]
        );

        if (admins.length === 0) {
            return res.status(401).json({
                success: false,
                message: "Invalid username or password."
            });
        }

        const admin = admins[0];

        // Compare password
        const passwordMatch = await bcrypt.compare(
            password,
            admin.password
        );

        if (!passwordMatch) {
            return res.status(401).json({
                success: false,
                message: "Invalid username or password."
            });
        }

        // Generate JWT token
        const token = jwt.sign(
            {
                id: admin.id,
                username: admin.username,
                role: "admin"
            },
            process.env.JWT_SECRET,
            {
                expiresIn: "1d"
            }
        );

        // Successful login
        res.json({
            success: true,
            message: "Admin login successful!",
            token: token,
            admin: {
                id: admin.id,
                username: admin.username
            }
        });

    } catch (error) {

        console.error("Admin Login Error:", error.message);

        res.status(500).json({
            success: false,
            message: "Server error during login."
        });

    }

};
require("dotenv").config();

const db = require("./config/db");
const bcrypt = require("bcryptjs");

async function createAdmin() {
    try {
        const username = String(process.env.ADMIN_USERNAME || "").trim();
        const password = process.env.ADMIN_PASSWORD;

        if (!username || !password) {
            throw new Error(
                "Set ADMIN_USERNAME and ADMIN_PASSWORD before creating an admin account."
            );
        }

        if (username.length > 100) {
            throw new Error("ADMIN_USERNAME cannot exceed 100 characters.");
        }

        // Create admins table
        await db.query(`
            CREATE TABLE IF NOT EXISTS admins (
                id INT AUTO_INCREMENT PRIMARY KEY,
                username VARCHAR(100) NOT NULL UNIQUE,
                password VARCHAR(255) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Check existing admin
        const [existing] = await db.query(
            "SELECT id FROM admins WHERE username = ?",
            [username]
        );

        if (existing.length > 0) {
            console.log("Admin account already exists.");
        } else {
            await db.query(
                "INSERT INTO admins (username, password) VALUES (?, ?)",
                [username, hashedPassword]
            );

            console.log("Admin account created successfully.");
        }

    } catch (error) {
        console.error("Admin Creation Error:", error.message);
        process.exitCode = 1;
    } finally {
        await db.end();
    }
}

createAdmin();
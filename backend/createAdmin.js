require("dotenv").config();

const db = require("./config/db");
const bcrypt = require("bcryptjs");

async function createAdmin() {
    try {
        // Create admins table
        await db.query(`
            CREATE TABLE IF NOT EXISTS admins (
                id INT AUTO_INCREMENT PRIMARY KEY,
                username VARCHAR(100) NOT NULL UNIQUE,
                password VARCHAR(255) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Admin login credentials
        const username = "admin";
        const password = "BrainBattel@2026";

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Check existing admin
        const [existing] = await db.query(
            "SELECT id FROM admins WHERE username = ?",
            [username]
        );

        if (existing.length > 0) {
            console.log("Admin account already exists!");
        } else {
            await db.query(
                "INSERT INTO admins (username, password) VALUES (?, ?)",
                [username, hashedPassword]
            );

            console.log("Admin account created successfully!");
        }

        console.log("Username:", username);
        console.log("Password: BrainBattel@2026");

    } catch (error) {
        console.error("Admin Creation Error:", error.message);
    } finally {
        await db.end();
    }
}

createAdmin();
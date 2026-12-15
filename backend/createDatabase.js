require("dotenv").config();

const mysql = require("mysql2/promise");

async function createDatabase() {
    let connection;

    try {
        connection = await mysql.createConnection({
            host: process.env.DB_HOST,
            port: process.env.DB_PORT || 4000,
            user: process.env.DB_USER,
            password: process.env.DB_PASSWORD,
            ssl: {
                minVersion: "TLSv1.2"
            }
        });

        await connection.query(
            "CREATE DATABASE IF NOT EXISTS brain_battel_2026"
        );

        console.log("BRAIN BATTEL 2026 database created successfully!");

    } catch (error) {
        console.error("Database Creation Error:", error.message);

    } finally {
        if (connection) {
            await connection.end();
        }
    }
}

createDatabase();
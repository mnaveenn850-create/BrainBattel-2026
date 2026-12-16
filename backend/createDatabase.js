require("dotenv").config();

const mysql = require("mysql2/promise");

async function createDatabase() {
    let connection;

    try {
        const requiredEnvironment = [
            "DB_HOST",
            "DB_USER",
            "DB_PASSWORD"
        ];
        const missingEnvironment = requiredEnvironment.filter(
            name => !process.env[name]
        );

        if (missingEnvironment.length) {
            throw new Error(
                `Missing required environment variables: ${missingEnvironment.join(", ")}`
            );
        }

        const databaseName = process.env.DB_NAME || "brain_battel_2026";

        if (!/^[A-Za-z0-9_]+$/.test(databaseName)) {
            throw new Error("DB_NAME contains unsupported characters.");
        }

        connection = await mysql.createConnection({
            host: process.env.DB_HOST,
            port: process.env.DB_PORT || 4000,
            user: process.env.DB_USER,
            password: process.env.DB_PASSWORD,
            ssl: {
                minVersion: "TLSv1.2"
            }
        });

        await connection.query(`CREATE DATABASE IF NOT EXISTS \`${databaseName}\``);

        console.log("BRAIN BATTEL 2026 database created successfully!");

    } catch (error) {
        console.error("Database Creation Error:", error.message);
        process.exitCode = 1;

    } finally {
        if (connection) {
            await connection.end();
        }
    }
}

createDatabase();
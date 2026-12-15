// Import MySQL and environment configuration
const mysql = require("mysql2/promise");
require("dotenv").config();

// Create MySQL connection pool
const db = mysql.createPool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 4000,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,

    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,

    // Enable secure TLS connection for TiDB Cloud
    ssl: {
        minVersion: "TLSv1.2"
    }
});

// Export database connection
module.exports = db;
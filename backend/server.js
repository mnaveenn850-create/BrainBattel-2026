const express = require("express");
const cors = require("cors");
const path = require("path");
require("dotenv").config();

const db = require("./config/db");

// Import routes
const authRoutes = require("./routes/authRoutes");
const questionRoutes = require("./routes/questionRoutes");
const leaderboardRoutes = require("./routes/leaderboardRoutes");
const adminAuth = require("./middleware/authMiddleware");

// Create Express application
const app = express();

// Middleware
const defaultCorsOrigins = [
    "https://brainbattel-2026-frontend.vercel.app",
    "https://brainbattel-2026.onrender.com",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5500",
    "http://127.0.0.1:5500",
    "http://localhost:5000",
    "http://127.0.0.1:5000"
];
const allowedCorsOrigins = new Set(
    (process.env.CORS_ORIGINS || defaultCorsOrigins.join(","))
        .split(",")
        .map(origin => origin.trim())
        .filter(Boolean)
);

app.use(cors({
    origin(origin, callback) {
        callback(null, !origin || allowedCorsOrigins.has(origin));
    }
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve frontend files
app.use(express.static(path.join(__dirname, "../frontend")));

// Home route
app.get("/", (req, res) => {
    res.send("BRAIN BATTEL 2026 Backend Running Successfully!");
});

// Database connection test
app.get("/api/db-test", async (req, res) => {
    try {
        await db.query("SELECT 1");

        res.json({
            success: true,
            message: "Database connected successfully."
        });

    } catch (error) {
        console.error("Database Error:", error);

        res.status(500).json({
            success: false,
            message: "Database connection failed."
        });
    }
});

// Create team registration table
async function createTeamTable() {
    await db.query(`
        CREATE TABLE IF NOT EXISTS team_registrations (
            id INT AUTO_INCREMENT PRIMARY KEY,
            team_name VARCHAR(100) NOT NULL UNIQUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);

    await db.query(`
        CREATE TABLE IF NOT EXISTS team_round_scores (
            id INT AUTO_INCREMENT PRIMARY KEY,
            team_id INT NOT NULL,
            round_number TINYINT UNSIGNED NOT NULL,
            score INT NOT NULL DEFAULT 0,
            UNIQUE KEY uq_team_round_score (team_id, round_number)
        )
    `);

    await db.query(`
        CREATE TABLE IF NOT EXISTS team_question_scores (
            question_id INT NOT NULL PRIMARY KEY,
            team_id INT NOT NULL,
            round_number TINYINT UNSIGNED NOT NULL,
            marks INT NOT NULL DEFAULT 5,
            awarded TINYINT(1) NOT NULL DEFAULT 1,
            KEY idx_team_question_scores_team_round (team_id, round_number)
        )
    `);

    await db.query(`
        CREATE TABLE IF NOT EXISTS demo_questions (
            id INT AUTO_INCREMENT PRIMARY KEY,
            question_text TEXT NOT NULL,
            option_a TEXT,
            option_b TEXT,
            option_c TEXT,
            option_d TEXT,
            correct_answer TEXT NOT NULL
        )
    `);

    console.log("Runtime tables ready!");
}

// Register teams
app.post("/api/teams/register", async (req, res) => {
    let connection;

    try {
        const teams = req.body && req.body.teams;

        if (!Array.isArray(teams) || teams.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Please provide team names."
            });
        }

        if (teams.length > 40) {
            return res.status(400).json({
                success: false,
                message: "Maximum 40 teams are allowed."
            });
        }

        if (teams.some(team => typeof team !== "string")) {
            return res.status(400).json({
                success: false,
                message: "Every team name must be text."
            });
        }

        const cleanTeams = teams.map(team =>
            team.trim()
        );

        if (cleanTeams.some(team => !team)) {
            return res.status(400).json({
                success: false,
                message: "Team names cannot be empty."
            });
        }

        if (cleanTeams.some(team => team.length > 100)) {
            return res.status(400).json({
                success: false,
                message: "Team names cannot exceed 100 characters."
            });
        }

        const uniqueTeams = new Set(
            cleanTeams.map(team => team.toLowerCase())
        );

        if (uniqueTeams.size !== cleanTeams.length) {
            return res.status(400).json({
                success: false,
                message: "Duplicate team names are not allowed."
            });
        }

        connection = await db.getConnection();
        await connection.beginTransaction();

        for (const team of cleanTeams) {
            const [existingTeams] = await connection.query(
                `SELECT id
                 FROM team_registrations
                 WHERE LOWER(team_name) = LOWER(?)
                 LIMIT 1
                 FOR UPDATE`,
                [team]
            );

            if (existingTeams.length) {
                await connection.rollback();
                return res.status(409).json({
                    success: false,
                    message: "One or more team names are already registered."
                });
            }

            await connection.query(
                "INSERT INTO team_registrations (team_name) VALUES (?)",
                [team]
            );
        }

        await connection.commit();

        res.status(201).json({
            success: true,
            message: "Teams registered successfully!",
            teams: cleanTeams
        });

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Team Registration Rollback Error:", rollbackError);
            }
        }

        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                success: false,
                message: "One or more team names are already registered."
            });
        }

        console.error("Team Registration Error:", error);

        res.status(500).json({
            success: false,
            message: "Team registration failed."
        });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// Get registered teams
app.get("/api/teams", async (req, res) => {
    try {
        const [teams] = await db.query(
            "SELECT * FROM team_registrations ORDER BY id DESC"
        );

        res.json({
            success: true,
            total: teams.length,
            teams
        });

    } catch (error) {
        console.error("Get Teams Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to fetch teams."
        });
    }
});

// EDIT TEAM NAME
app.put("/api/teams/:id", adminAuth, async (req, res) => {
    try {
        const teamId = Number(req.params.id);
        const teamName = String(req.body.team_name || "").trim();

        if (!Number.isInteger(teamId) || teamId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid team ID."
            });
        }

        if (!teamName) {
            return res.status(400).json({
                success: false,
                message: "Team name cannot be empty."
            });
        }

        if (teamName.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Team name cannot exceed 100 characters."
            });
        }

        const [existing] = await db.query(
            `SELECT id FROM team_registrations
             WHERE LOWER(team_name) = LOWER(?) AND id <> ?`,
            [teamName, teamId]
        );

        if (existing.length > 0) {
            return res.status(409).json({
                success: false,
                message: "This team name is already registered."
            });
        }

        const [result] = await db.query(
            `UPDATE team_registrations
             SET team_name = ?
             WHERE id = ?`,
            [teamName, teamId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Team not found."
            });
        }

        res.json({
            success: true,
            message: "Team name updated successfully!",
            team: {
                id: teamId,
                team_name: teamName
            }
        });

    } catch (error) {
        console.error("Edit Team Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to update team name."
        });
    }
});

// DELETE TEAM
app.delete("/api/teams/:id", adminAuth, async (req, res) => {

    let connection;

    try {
        const teamId = Number(req.params.id);

        if (!Number.isInteger(teamId) || teamId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid team ID."
            });
        }

        connection = await db.getConnection();

        await connection.beginTransaction();

        const [teams] = await connection.query(
            "SELECT id, team_name FROM team_registrations WHERE id = ? FOR UPDATE",
            [teamId]
        );

        if (teams.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: "Team not found."
            });
        }

        // Delete the team's saved round scores first.
        await connection.query(
            "DELETE FROM team_round_scores WHERE team_id = ?",
            [teamId]
        );

        await connection.query(
            "DELETE FROM team_question_scores WHERE team_id = ?",
            [teamId]
        );

        // Delete the registered team.
        await connection.query(
            "DELETE FROM team_registrations WHERE id = ?",
            [teamId]
        );

        await connection.commit();

        res.json({
            success: true,
            message: "Team and its saved scores deleted successfully!",
            deletedTeam: teams[0]
        });

    } catch (error) {

        if (connection) {
            await connection.rollback();
        }

        console.error("Delete Team Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to delete team."
        });

    } finally {

        if (connection) {
            connection.release();
        }
    }
});

// Admin authentication routes
app.use("/api/auth", authRoutes);

// Question Management routes
app.use("/api", questionRoutes);

// Leaderboard routes
app.use("/api", leaderboardRoutes);

// Start server
const PORT = process.env.PORT || 5000;

async function startServer() {
    const requiredEnvironment = [
        "DB_HOST",
        "DB_USER",
        "DB_PASSWORD",
        "DB_NAME",
        "JWT_SECRET"
    ];
    const missingEnvironment = requiredEnvironment.filter(
        name => !process.env[name]
    );

    if (missingEnvironment.length) {
        throw new Error(
            `Missing required environment variables: ${missingEnvironment.join(", ")}`
        );
    }

    await createTeamTable();

    app.listen(PORT, () => {
        console.log(
            `BRAIN BATTEL Server running on port ${PORT}`
        );
    });
}

if (require.main === module) {
    startServer().catch(error => {
        console.error("Server startup failed:", error.message);
        db.end()
            .catch(closeError => {
                console.error("Database pool cleanup failed:", closeError.message);
            })
            .finally(() => {
                process.exitCode = 1;
            });
    });
}

module.exports = app;
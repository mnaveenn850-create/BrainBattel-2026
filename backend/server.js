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
app.use(cors());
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
        const [result] = await db.query(
            "SELECT DATABASE() AS database_name"
        );

        res.json({
            success: true,
            message: "Database connected successfully!",
            database: result[0].database_name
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
    try {
        await db.query(`
            CREATE TABLE IF NOT EXISTS team_registrations (
                id INT AUTO_INCREMENT PRIMARY KEY,
                team_name VARCHAR(100) NOT NULL UNIQUE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        console.log("Team registration table ready!");

    } catch (error) {
        console.error("Team Table Error:", error.message);
    }
}

// Register teams
app.post("/api/teams/register", async (req, res) => {
    try {
        const { teams } = req.body;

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

        const cleanTeams = teams.map(team =>
            String(team).trim()
        );

        if (cleanTeams.some(team => !team)) {
            return res.status(400).json({
                success: false,
                message: "Team names cannot be empty."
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

        for (const team of cleanTeams) {
            await db.query(
                "INSERT INTO team_registrations (team_name) VALUES (?)",
                [team]
            );
        }

        res.status(201).json({
            success: true,
            message: "Teams registered successfully!",
            teams: cleanTeams
        });

    } catch (error) {
        console.error("Team Registration Error:", error);

        res.status(500).json({
            success: false,
            message: "Team registration failed."
        });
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
    await createTeamTable();

    app.listen(PORT, () => {
        console.log(
            `BRAIN BATTEL Server running on port ${PORT}`
        );
    });
}

startServer();
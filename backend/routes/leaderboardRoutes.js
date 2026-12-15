const express = require("express");
const router = express.Router();
const db = require("../config/db");

// ==========================================
// RESET ALL SCORES FOR A NEW GAME
// ==========================================

router.post("/reset-scores", async (req, res) => {

    let connection;

    try {

        connection = await db.getConnection();

        await connection.beginTransaction();

        await connection.query(
            "DELETE FROM team_round_scores"
        );

        await connection.commit();

        res.json({
            success: true,
            message: "All team scores have been reset successfully."
        });

    } catch (error) {

        if (connection) {
            await connection.rollback();
        }

        console.error("Reset Scores Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to reset team scores."
        });

    } finally {

        if (connection) {
            connection.release();
        }
    }
});


// ==========================================
// GET LEADERBOARD
// ==========================================

router.get("/leaderboard", async (req, res) => {

    try {

        const [teams] = await db.query(`
            SELECT
                t.id AS team_id,
                t.team_name,

                COALESCE(MAX(
                    CASE WHEN s.round_number = 1
                    THEN s.score END
                ), 0) AS round1_score,

                COALESCE(MAX(
                    CASE WHEN s.round_number = 2
                    THEN s.score END
                ), 0) AS round2_score,

                COALESCE(MAX(
                    CASE WHEN s.round_number = 3
                    THEN s.score END
                ), 0) AS round3_score,

                (
                    COALESCE(MAX(
                        CASE WHEN s.round_number = 1
                        THEN s.score END
                    ), 0)
                    +
                    COALESCE(MAX(
                        CASE WHEN s.round_number = 2
                        THEN s.score END
                    ), 0)
                    +
                    COALESCE(MAX(
                        CASE WHEN s.round_number = 3
                        THEN s.score END
                    ), 0)
                ) AS total_score

            FROM team_registrations t

            LEFT JOIN team_round_scores s
                ON t.id = s.team_id

            GROUP BY t.id, t.team_name

            ORDER BY
                total_score DESC,
                t.team_name ASC
        `);

        res.json({
            success: true,
            total: teams.length,
            teams
        });

    } catch (error) {

        console.error("Leaderboard API Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to load leaderboard."
        });
    }
});


// ==========================================
// SAVE OR UPDATE TEAM ROUND SCORE
// ==========================================

router.post("/score", async (req, res) => {

    let connection;

    try {

        const teamId = Number(req.body.team_id);
        const roundNumber = Number(req.body.round_number);
        const change = Number(req.body.change);

        if (!Number.isInteger(teamId) || teamId <= 0) {

            return res.status(400).json({
                success: false,
                message: "Invalid team ID."
            });
        }

        if (![1, 2, 3].includes(roundNumber)) {

            return res.status(400).json({
                success: false,
                message: "Invalid round number."
            });
        }

        if (![5, -5].includes(change)) {

            return res.status(400).json({
                success: false,
                message: "Score change must be +5 or -5."
            });
        }

        connection = await db.getConnection();

        await connection.beginTransaction();

        const [teamRows] = await connection.query(
            "SELECT id FROM team_registrations WHERE id = ?",
            [teamId]
        );

        if (!teamRows.length) {

            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: "Team not found."
            });
        }

        const [scoreRows] = await connection.query(
            `SELECT id, score
             FROM team_round_scores
             WHERE team_id = ? AND round_number = ?
             ORDER BY id ASC
             LIMIT 1
             FOR UPDATE`,
            [teamId, roundNumber]
        );

        let newScore = 0;

        if (scoreRows.length > 0) {

            const existingScore = Number(scoreRows[0].score);

            newScore = existingScore + change;

            if (newScore < 0) {

                await connection.rollback();

                return res.status(400).json({
                    success: false,
                    message: "Cannot undo. No saved marks are available."
                });
            }

            await connection.query(
                `UPDATE team_round_scores
                 SET score = ?
                 WHERE id = ?`,
                [newScore, scoreRows[0].id]
            );

        } else {

            if (change < 0) {

                await connection.rollback();

                return res.status(400).json({
                    success: false,
                    message: "No saved score exists to undo."
                });
            }

            newScore = change;

            await connection.query(
                `INSERT INTO team_round_scores
                 (team_id, round_number, score)
                 VALUES (?, ?, ?)`,
                [teamId, roundNumber, newScore]
            );
        }

        await connection.commit();

        res.json({
            success: true,
            message: "Score saved successfully.",
            team_id: teamId,
            round_number: roundNumber,
            round_score: newScore
        });

    } catch (error) {

        if (connection) {
            await connection.rollback();
        }

        console.error("Save Score Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to save score.",
            error: error.message
        });

    } finally {

        if (connection) {
            connection.release();
        }
    }
});


module.exports = router;
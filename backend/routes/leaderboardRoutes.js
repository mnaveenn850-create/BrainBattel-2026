const express = require("express");
const router = express.Router();
const db = require("../config/db");
const adminAuth = require("../middleware/authMiddleware");

// ==========================================
// RESET ALL SCORES FOR A NEW GAME
// ==========================================

router.post("/reset-scores", adminAuth, async (req, res) => {

    let connection;

    try {

        connection = await db.getConnection();

        await connection.beginTransaction();

        await connection.query(
            "SELECT id FROM team_registrations FOR UPDATE"
        );

        await connection.query(
            "DELETE FROM team_question_scores"
        );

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
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Reset Scores Rollback Error:", rollbackError);
            }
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

router.post("/score", adminAuth, async (req, res) => {

    let connection;

    try {

        const teamId = Number(req.body.team_id);
        const roundNumber = Number(req.body.round_number);
        const change = Number(req.body.change);
        const questionId = Number(req.body.question_id);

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

        if (!Number.isInteger(questionId) || questionId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid question ID."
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
            "SELECT id FROM team_registrations WHERE id = ? FOR UPDATE",
            [teamId]
        );

        if (!teamRows.length) {

            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: "Team not found."
            });
        }

        const [questionRows] = await connection.query(
            `SELECT q.id
             FROM questions q
             INNER JOIN rounds r ON r.id = q.round_id
             WHERE q.id = ? AND r.round_number = ?
             FOR UPDATE`,
            [questionId, roundNumber]
        );

        if (!questionRows.length) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: "Question not found for the selected round."
            });
        }

        const [questionScoreRows] = await connection.query(
            `SELECT team_id, round_number, marks, awarded
             FROM team_question_scores
             WHERE question_id = ?
             FOR UPDATE`,
            [questionId]
        );

        const questionScore = questionScoreRows[0];

        if (
            questionScore &&
            (
                Number(questionScore.round_number) !== roundNumber ||
                (Number(questionScore.awarded) === 1 &&
                    Number(questionScore.team_id) !== teamId)
            )
        ) {
            await connection.rollback();

            return res.status(409).json({
                success: false,
                message: "This question already has a score for another team."
            });
        }

        const [scoreRows] = await connection.query(
            `SELECT id, score
             FROM team_round_scores
             WHERE team_id = ? AND round_number = ?
             FOR UPDATE`,
            [teamId, roundNumber]
        );

        if (scoreRows.length > 1) {
            throw new Error(
                "Multiple score rows exist for the same team and round."
            );
        }

        const existingScore = scoreRows.length
            ? Number(scoreRows[0].score)
            : 0;
        const maxScores = {1: 100, 2: 75, 3: 50};
        let newScore = existingScore;

        if (change > 0) {
            if (questionScore && Number(questionScore.awarded) === 1) {
                await connection.commit();

                return res.json({
                    success: true,
                    duplicate: true,
                    message: "This question has already been scored.",
                    team_id: teamId,
                    round_number: roundNumber,
                    round_score: existingScore
                });
            }

            newScore += change;

            if (newScore > maxScores[roundNumber]) {
                await connection.rollback();

                return res.status(400).json({
                    success: false,
                    message: "The maximum score for this round has been reached."
                });
            }

            if (questionScore) {
                await connection.query(
                    `UPDATE team_question_scores
                     SET team_id = ?, round_number = ?, marks = 5, awarded = 1
                     WHERE question_id = ?`,
                    [teamId, roundNumber, questionId]
                );
            } else {
                await connection.query(
                    `INSERT INTO team_question_scores
                     (question_id, team_id, round_number, marks, awarded)
                     VALUES (?, ?, ?, 5, 1)`,
                    [questionId, teamId, roundNumber]
                );
            }

            if (scoreRows.length) {
                await connection.query(
                    `UPDATE team_round_scores
                     SET score = ?
                     WHERE id = ?`,
                    [newScore, scoreRows[0].id]
                );
            } else {
                await connection.query(
                    `INSERT INTO team_round_scores
                     (team_id, round_number, score)
                     VALUES (?, ?, ?)`,
                    [teamId, roundNumber, newScore]
                );
            }
        } else {
            if (!questionScore) {
                await connection.rollback();

                return res.status(400).json({
                    success: false,
                    message: "No saved score exists to undo for this question."
                });
            }

            if (Number(questionScore.team_id) !== teamId) {
                await connection.rollback();

                return res.status(409).json({
                    success: false,
                    message: "This question was scored for another team."
                });
            }

            if (Number(questionScore.awarded) === 0) {
                await connection.commit();

                return res.json({
                    success: true,
                    duplicate: true,
                    message: "This question score was already undone.",
                    team_id: teamId,
                    round_number: roundNumber,
                    round_score: existingScore
                });
            }

            if (existingScore < Number(questionScore.marks)) {
                throw new Error(
                    "Saved team score is lower than the question score being undone."
                );
            }

            newScore = existingScore - Number(questionScore.marks);

            await connection.query(
                `UPDATE team_question_scores
                 SET awarded = 0
                 WHERE question_id = ?`,
                [questionId]
            );

            await connection.query(
                `UPDATE team_round_scores
                 SET score = ?
                 WHERE id = ?`,
                [newScore, scoreRows[0].id]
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
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Save Score Rollback Error:", rollbackError);
            }
        }

        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                success: false,
                message: "This question has already been scored."
            });
        }

        console.error("Save Score Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to save score."
        });

    } finally {

        if (connection) {
            connection.release();
        }
    }
});


module.exports = router;
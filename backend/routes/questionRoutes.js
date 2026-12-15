const express = require("express");
const router = express.Router();

const db = require("../config/db");
const adminAuth = require("../middleware/authMiddleware");

// ==========================================
// GET COMPETITIONS
// ==========================================
router.get("/competitions", async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT
                id AS competition_id,
                title AS competition_name,
                status
            FROM competitions
            ORDER BY id DESC
        `);

        res.json({
            success: true,
            competitions: rows
        });

    } catch (error) {
        console.error("Competition Error:", error);

        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// ==========================================
// GET ROUNDS
// ==========================================
router.get("/rounds", async (req, res) => {
    try {
        const { competition_id } = req.query;

        let sql = `
            SELECT
                id AS round_id,
                competition_id,
                round_number,
                round_name,
                difficulty,
                total_questions,
                status
            FROM rounds
        `;

        const params = [];

        if (competition_id) {
            sql += " WHERE competition_id = ?";
            params.push(competition_id);
        }

        sql += " ORDER BY round_number ASC";

        const [rows] = await db.query(sql, params);

        res.json({
            success: true,
            rounds: rows
        });

    } catch (error) {
        console.error("Rounds Error:", error);

        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// ==========================================
// GET QUESTIONS
// ==========================================
router.get("/questions", async (req, res) => {
    try {
        const { round_id } = req.query;

        if (!round_id) {
            return res.status(400).json({
                success: false,
                message: "Round ID is required."
            });
        }

        const [rows] = await db.query(
            `SELECT
                id AS question_id,
                id,
                round_id,
                question_number,
                question_text,
                option_a,
                option_b,
                option_c,
                option_d,
                correct_answer,
                marks
             FROM questions
             WHERE round_id = ?
             ORDER BY question_number ASC`,
            [round_id]
        );

        res.json({
            success: true,
            total: rows.length,
            questions: rows
        });

    } catch (error) {
        console.error("Get Questions Error:", error);

        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// ==========================================
// VALIDATE QUESTION
// ==========================================
function validateQuestion(question) {

    const requiredFields = [
        "question_text",
        "option_a",
        "option_b",
        "option_c",
        "option_d"
    ];

    for (const field of requiredFields) {
        if (
            !question[field] ||
            !String(question[field]).trim()
        ) {
            return `${field} is missing.`;
        }
    }

    const answer = String(question.correct_answer || "")
        .trim()
        .toUpperCase();

    if (!["A", "B", "C", "D"].includes(answer)) {
        return "Correct answer must be A, B, C or D.";
    }

    return null;
}

// ==========================================
// ADD SINGLE QUESTION
// ==========================================
router.post("/questions", adminAuth, async (req, res) => {

    try {
        const {
            round_id,
            question_text,
            option_a,
            option_b,
            option_c,
            option_d,
            correct_answer,
            marks
        } = req.body;

        const question = {
            question_text,
            option_a,
            option_b,
            option_c,
            option_d,
            correct_answer
        };

        const error = validateQuestion(question);

        if (!round_id || error) {
            return res.status(400).json({
                success: false,
                message: error || "Round ID is required."
            });
        }

        const connection = await db.getConnection();

        try {
            await connection.beginTransaction();

            const [numberRows] = await connection.query(
                `SELECT COALESCE(MAX(question_number), 0) + 1 AS next_number
                 FROM questions
                 WHERE round_id = ?
                 FOR UPDATE`,
                [round_id]
            );

            const questionNumber = numberRows[0].next_number;

            await connection.query(
                `INSERT INTO questions
                (
                    round_id,
                    question_number,
                    question_text,
                    option_a,
                    option_b,
                    option_c,
                    option_d,
                    correct_answer,
                    marks
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    round_id,
                    questionNumber,
                    question_text.trim(),
                    option_a.trim(),
                    option_b.trim(),
                    option_c.trim(),
                    option_d.trim(),
                    correct_answer.toUpperCase(),
                    marks || 5
                ]
            );

            await connection.commit();

            res.status(201).json({
                success: true,
                message: "Question added successfully.",
                question_number: questionNumber
            });

        } catch (error) {
            await connection.rollback();
            throw error;

        } finally {
            connection.release();
        }

    } catch (error) {
        console.error("Add Question Error:", error);

        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// ==========================================
// ADD MULTIPLE QUESTIONS IN ONE REQUEST
// ==========================================
router.post("/questions/bulk", adminAuth, async (req, res) => {

    let connection;

    try {
        const { round_id, questions } = req.body;

        if (!round_id) {
            return res.status(400).json({
                success: false,
                message: "Round ID is required."
            });
        }

        if (!Array.isArray(questions) || questions.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Please provide questions."
            });
        }

        if (questions.length !== 20) {
            return res.status(400).json({
                success: false,
                message: "Please submit exactly 20 questions."
            });
        }

        // Validate all questions before database insertion.
        for (let i = 0; i < questions.length; i++) {

            const error = validateQuestion(questions[i]);

            if (error) {
                return res.status(400).json({
                    success: false,
                    message: `Question ${i + 1}: ${error}`
                });
            }
        }

        connection = await db.getConnection();

        await connection.beginTransaction();

        // Confirm round exists.
        const [rounds] = await connection.query(
            "SELECT id FROM rounds WHERE id = ? FOR UPDATE",
            [round_id]
        );

        if (rounds.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: "Selected round does not exist."
            });
        }

        // Find next available question number.
        const [numberRows] = await connection.query(
            `SELECT COALESCE(MAX(question_number), 0) + 1 AS next_number
             FROM questions
             WHERE round_id = ?`,
            [round_id]
        );

        let questionNumber = Number(numberRows[0].next_number);

        // Insert all 20 questions.
        for (const question of questions) {

            await connection.query(
                `INSERT INTO questions
                (
                    round_id,
                    question_number,
                    question_text,
                    option_a,
                    option_b,
                    option_c,
                    option_d,
                    correct_answer,
                    marks
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    round_id,
                    questionNumber,
                    question.question_text.trim(),
                    question.option_a.trim(),
                    question.option_b.trim(),
                    question.option_c.trim(),
                    question.option_d.trim(),
                    question.correct_answer.trim().toUpperCase(),
                    question.marks || 5
                ]
            );

            questionNumber++;
        }

        await connection.commit();

        res.status(201).json({
            success: true,
            message: "All 20 questions saved successfully!",
            added: 20,
            total: questionNumber - 1
        });

    } catch (error) {

        if (connection) {
            await connection.rollback();
        }

        console.error("Bulk Question Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to save questions.",
            error: error.message
        });

    } finally {

        if (connection) {
            connection.release();
        }
    }
});

// ==========================================
// UPDATE QUESTION
// ==========================================
router.put("/questions/:id", adminAuth, async (req, res) => {

    try {
        const {
            round_id,
            question_text,
            option_a,
            option_b,
            option_c,
            option_d,
            correct_answer,
            marks
        } = req.body;

        const error = validateQuestion(req.body);

        if (!round_id || error) {
            return res.status(400).json({
                success: false,
                message: error || "Round ID is required."
            });
        }

        const [result] = await db.query(
            `UPDATE questions SET
                round_id = ?,
                question_text = ?,
                option_a = ?,
                option_b = ?,
                option_c = ?,
                option_d = ?,
                correct_answer = ?,
                marks = ?
             WHERE id = ?`,
            [
                round_id,
                question_text.trim(),
                option_a.trim(),
                option_b.trim(),
                option_c.trim(),
                option_d.trim(),
                correct_answer.toUpperCase(),
                marks || 5,
                req.params.id
            ]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Question not found."
            });
        }

        res.json({
            success: true,
            message: "Question updated successfully."
        });

    } catch (error) {
        console.error("Update Question Error:", error);

        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// ==========================================
// DELETE QUESTION
// ==========================================
router.delete("/questions/:id", adminAuth, async (req, res) => {

    try {
        const [result] = await db.query(
            "DELETE FROM questions WHERE id = ?",
            [req.params.id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Question not found."
            });
        }

        res.json({
            success: true,
            message: "Question deleted successfully."
        });

    } catch (error) {
        console.error("Delete Question Error:", error);

        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// ==========================================
// GET DEMO QUESTIONS
// ==========================================
router.get("/demo-questions", async (req, res) => {

    try {
        const [rows] = await db.query(
            "SELECT * FROM demo_questions ORDER BY id ASC"
        );

        res.json({
            success: true,
            total: rows.length,
            demoQuestions: rows
        });

    } catch (error) {
        console.error("Demo Questions Error:", error);

        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// ==========================================
// ADD DEMO QUESTION
// ==========================================
router.post("/demo-questions", adminAuth, async (req, res) => {

    try {
        const {
            question_text,
            option_a,
            option_b,
            option_c,
            option_d,
            correct_answer
        } = req.body;

        const error = validateQuestion(req.body);

        if (error) {
            return res.status(400).json({
                success: false,
                message: error
            });
        }

        await db.query(
            `INSERT INTO demo_questions
            (
                question_text,
                option_a,
                option_b,
                option_c,
                option_d,
                correct_answer
            )
            VALUES (?, ?, ?, ?, ?, ?)`,
            [
                question_text.trim(),
                option_a.trim(),
                option_b.trim(),
                option_c.trim(),
                option_d.trim(),
                correct_answer.toUpperCase()
            ]
        );

        res.status(201).json({
            success: true,
            message: "Demo question added successfully."
        });

    } catch (error) {
        console.error("Add Demo Question Error:", error);

        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// ==========================================
// DELETE DEMO QUESTION
// ==========================================
router.delete("/demo-questions/:id", adminAuth, async (req, res) => {

    try {
        const [result] = await db.query(
            "DELETE FROM demo_questions WHERE id = ?",
            [req.params.id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Demo question not found."
            });
        }

        res.json({
            success: true,
            message: "Demo question deleted successfully."
        });

    } catch (error) {
        console.error("Delete Demo Question Error:", error);

        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

module.exports = router;
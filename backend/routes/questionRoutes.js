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
            message: "Unable to load competitions."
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
            message: "Unable to load rounds."
        });
    }
});

// ==========================================
// GET QUESTIONS
// ==========================================
router.get("/questions", adminAuth, async (req, res) => {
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
            message: "Unable to load questions."
        });
    }
});

// ==========================================
// VALIDATE QUESTION
// ==========================================
function validateQuestion(question) {
    if (
        !question ||
        !String(question.question_text || "").trim()
    ) {
        return "Question text is required.";
    }

    if (!String(question.correct_answer || "").trim()) {
        return "Full-text answer is required.";
    }

    if (
        question.marks !== undefined &&
        question.marks !== null &&
        question.marks !== "" &&
        Number(question.marks) !== 5
    ) {
        return "Each question must be worth 5 marks.";
    }

    return null;
}

function normalizeCorrectAnswer(answer) {
    return String(answer || "").trim();
}

function isPositiveInteger(value) {
    const number = Number(value);
    return Number.isInteger(number) && number > 0;
}

async function findDuplicateQuestion(
    queryable,
    table,
    questionText,
    roundId = null,
    excludeId = null
) {
    const params = [questionText];
    let sql = `SELECT id FROM ${table}
               WHERE LOWER(TRIM(question_text)) = LOWER(?)`;

    if (roundId !== null) {
        sql += " AND round_id = ?";
        params.push(roundId);
    }

    if (excludeId !== null) {
        sql += " AND id <> ?";
        params.push(excludeId);
    }

    sql += " LIMIT 1";

    const [rows] = await queryable.query(sql, params);
    return rows.length > 0;
}

// ==========================================
// ADD SINGLE QUESTION
// ==========================================
router.post("/questions", adminAuth, async (req, res) => {
    let connection;

    try {
        const body = req.body || {};
        const roundId = Number(body.round_id);
        const questionText = String(body.question_text || "").trim();
        const correctAnswer = normalizeCorrectAnswer(body.correct_answer);
        const error = validateQuestion({
            question_text: questionText,
            correct_answer: correctAnswer,
            marks: body.marks
        });

        if (!isPositiveInteger(roundId) || error) {
            return res.status(400).json({
                success: false,
                message: error || "A valid round ID is required."
            });
        }

        connection = await db.getConnection();
        await connection.beginTransaction();

        const [roundRows] = await connection.query(
            "SELECT total_questions FROM rounds WHERE id = ? FOR UPDATE",
            [roundId]
        );

        if (!roundRows.length) {
            await connection.rollback();
            return res.status(404).json({
                success: false,
                message: "Selected round does not exist."
            });
        }

        const totalQuestions = Number(roundRows[0].total_questions);

        if (!Number.isInteger(totalQuestions) || totalQuestions < 1) {
            throw new Error("The selected round has an invalid question limit.");
        }

        const [numberRows] = await connection.query(
            `SELECT COALESCE(MAX(question_number), 0) + 1 AS next_number
             FROM questions
             WHERE round_id = ?`,
            [roundId]
        );

        const questionNumber = Number(numberRows[0].next_number);

        if (questionNumber > totalQuestions) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: "The selected round already has its maximum number of questions."
            });
        }

        if (
            await findDuplicateQuestion(
                connection,
                "questions",
                questionText,
                roundId
            )
        ) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: "A question with the same text already exists in this round."
            });
        }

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
                roundId,
                questionNumber,
                questionText,
                "",
                "",
                "",
                "",
                correctAnswer,
                5
            ]
        );

        await connection.commit();

        res.status(201).json({
            success: true,
            message: "Question added successfully.",
            question_number: questionNumber
        });

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Add Question Rollback Error:", rollbackError);
            }
        }

        console.error("Add Question Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to add question."
        });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// ==========================================
// ADD MULTIPLE QUESTIONS IN ONE REQUEST
// ==========================================
router.post("/questions/bulk", adminAuth, async (req, res) => {

    let connection;

    try {
        const body = req.body || {};
        const roundId = Number(body.round_id);
        const questions = body.questions;

        if (!isPositiveInteger(roundId)) {
            return res.status(400).json({
                success: false,
                message: "A valid round ID is required."
            });
        }

        if (!Array.isArray(questions) || questions.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Please provide questions."
            });
        }

        const normalizedQuestions = [];
        const questionTexts = new Set();

        for (let i = 0; i < questions.length; i++) {
            const item = questions[i] || {};
            const question = {
                question_text: String(item.question_text || "").trim(),
                correct_answer: normalizeCorrectAnswer(item.correct_answer),
                marks: item.marks
            };

            const error = validateQuestion(question);

            if (error) {
                return res.status(400).json({
                    success: false,
                    message: `Question ${i + 1}: ${error}`
                });
            }

            const questionKey = question.question_text.toLowerCase();

            if (questionTexts.has(questionKey)) {
                return res.status(409).json({
                    success: false,
                    message: `Question ${i + 1}: duplicate question text in this batch.`
                });
            }

            questionTexts.add(questionKey);
            normalizedQuestions.push(question);
        }

        connection = await db.getConnection();

        await connection.beginTransaction();

        const [rounds] = await connection.query(
            "SELECT total_questions FROM rounds WHERE id = ? FOR UPDATE",
            [roundId]
        );

        if (rounds.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: "Selected round does not exist."
            });
        }

        const totalQuestions = Number(rounds[0].total_questions);

        if (!Number.isInteger(totalQuestions) || totalQuestions < 1) {
            throw new Error("The selected round has an invalid question limit.");
        }

        const [numberRows] = await connection.query(
            `SELECT COALESCE(MAX(question_number), 0) + 1 AS next_number
             FROM questions
             WHERE round_id = ?`,
            [roundId]
        );

        let questionNumber = Number(numberRows[0].next_number);

        if (questionNumber + normalizedQuestions.length - 1 > totalQuestions) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: "The questions exceed the selected round's remaining capacity."
            });
        }

        for (const question of normalizedQuestions) {
            if (
                await findDuplicateQuestion(
                    connection,
                    "questions",
                    question.question_text,
                    roundId
                )
            ) {
                await connection.rollback();
                return res.status(409).json({
                    success: false,
                    message: "A question with the same text already exists in this round."
                });
            }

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
                    roundId,
                    questionNumber,
                    question.question_text,
                    "",
                    "",
                    "",
                    "",
                    question.correct_answer,
                    5
                ]
            );

            questionNumber++;
        }

        await connection.commit();

        res.status(201).json({
            success: true,
            message: "Questions saved successfully.",
            added: normalizedQuestions.length,
            total: questionNumber - 1
        });

    } catch (error) {

        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Bulk Question Rollback Error:", rollbackError);
            }
        }

        console.error("Bulk Question Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to save questions."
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
    let connection;

    try {
        const body = req.body || {};
        const questionId = Number(req.params.id);
        const roundId = Number(body.round_id);
        const questionText = String(body.question_text || "").trim();
        const correctAnswer = normalizeCorrectAnswer(body.correct_answer);
        const error = validateQuestion({
            question_text: questionText,
            correct_answer: correctAnswer,
            marks: body.marks
        });

        if (!isPositiveInteger(questionId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid question ID."
            });
        }

        if (!isPositiveInteger(roundId) || error) {
            return res.status(400).json({
                success: false,
                message: error || "A valid round ID is required."
            });
        }

        connection = await db.getConnection();
        await connection.beginTransaction();

        const [existingRows] = await connection.query(
            `SELECT id, round_id, question_number
             FROM questions
             WHERE id = ?
             FOR UPDATE`,
            [questionId]
        );

        if (!existingRows.length) {
            await connection.rollback();
            return res.status(404).json({
                success: false,
                message: "Question not found."
            });
        }

        const existingQuestion = existingRows[0];
        let questionNumber = Number(existingQuestion.question_number);

        if (Number(existingQuestion.round_id) !== roundId) {
            const [scoreRows] = await connection.query(
                "SELECT question_id FROM team_question_scores WHERE question_id = ?",
                [questionId]
            );

            if (scoreRows.length) {
                await connection.rollback();
                return res.status(409).json({
                    success: false,
                    message: "A question that has been scored cannot be moved to another round."
                });
            }

            const [roundRows] = await connection.query(
                "SELECT total_questions FROM rounds WHERE id = ? FOR UPDATE",
                [roundId]
            );

            if (!roundRows.length) {
                await connection.rollback();
                return res.status(404).json({
                    success: false,
                    message: "Selected round does not exist."
                });
            }

            const [numberRows] = await connection.query(
                `SELECT COALESCE(MAX(question_number), 0) + 1 AS next_number
                 FROM questions
                 WHERE round_id = ?`,
                [roundId]
            );

            questionNumber = Number(numberRows[0].next_number);

            if (questionNumber > Number(roundRows[0].total_questions)) {
                await connection.rollback();
                return res.status(409).json({
                    success: false,
                    message: "The selected round already has its maximum number of questions."
                });
            }
        }

        if (
            await findDuplicateQuestion(
                connection,
                "questions",
                questionText,
                roundId,
                questionId
            )
        ) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: "A question with the same text already exists in this round."
            });
        }

        await connection.query(
            `UPDATE questions SET
                round_id = ?,
                question_number = ?,
                question_text = ?,
                option_a = '',
                option_b = '',
                option_c = '',
                option_d = '',
                correct_answer = ?,
                marks = 5
             WHERE id = ?`,
            [roundId, questionNumber, questionText, correctAnswer, questionId]
        );

        await connection.commit();

        res.json({
            success: true,
            message: "Question updated successfully."
        });

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Update Question Rollback Error:", rollbackError);
            }
        }

        console.error("Update Question Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to update question."
        });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// ==========================================
// DELETE QUESTION
// ==========================================
router.delete("/questions/:id", adminAuth, async (req, res) => {
    let connection;

    try {
        const questionId = Number(req.params.id);

        if (!isPositiveInteger(questionId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid question ID."
            });
        }

        connection = await db.getConnection();
        await connection.beginTransaction();

        const [questionRows] = await connection.query(
            "SELECT id FROM questions WHERE id = ? FOR UPDATE",
            [questionId]
        );

        if (!questionRows.length) {
            await connection.rollback();
            return res.status(404).json({
                success: false,
                message: "Question not found."
            });
        }

        const [scoreRows] = await connection.query(
            `SELECT awarded
             FROM team_question_scores
             WHERE question_id = ?
             FOR UPDATE`,
            [questionId]
        );

        if (scoreRows.some(score => Number(score.awarded) === 1)) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: "A question with an awarded score cannot be deleted."
            });
        }

        await connection.query(
            "DELETE FROM team_question_scores WHERE question_id = ?",
            [questionId]
        );

        await connection.query(
            "DELETE FROM questions WHERE id = ?",
            [questionId]
        );

        await connection.commit();

        res.json({
            success: true,
            message: "Question deleted successfully."
        });

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Delete Question Rollback Error:", rollbackError);
            }
        }

        console.error("Delete Question Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to delete question."
        });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// ==========================================
// GET DEMO QUESTIONS
// ==========================================
router.get("/demo-questions", adminAuth, async (req, res) => {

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
            message: "Unable to load demo questions."
        });
    }
});

// ==========================================
// ADD DEMO QUESTION
// ==========================================
router.post("/demo-questions", adminAuth, async (req, res) => {

    try {
        const body = req.body || {};
        const questionText = String(body.question_text || "").trim();
        const correctAnswer = normalizeCorrectAnswer(body.correct_answer);
        const error = validateQuestion({
            question_text: questionText,
            correct_answer: correctAnswer
        });

        if (error) {
            return res.status(400).json({
                success: false,
                message: error
            });
        }

        if (
            await findDuplicateQuestion(
                db,
                "demo_questions",
                questionText
            )
        ) {
            return res.status(409).json({
                success: false,
                message: "A demo question with the same text already exists."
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
                questionText,
                "",
                "",
                "",
                "",
                correctAnswer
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
            message: "Unable to add demo question."
        });
    }
});

// ==========================================
// UPDATE DEMO QUESTION
// ==========================================
router.put("/demo-questions/:id", adminAuth, async (req, res) => {

    try {
        const questionId = Number(req.params.id);
        const body = req.body || {};
        const questionText = String(body.question_text || "").trim();
        const correctAnswer = normalizeCorrectAnswer(body.correct_answer);
        const error = validateQuestion({
            question_text: questionText,
            correct_answer: correctAnswer
        });

        if (!isPositiveInteger(questionId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid demo question ID."
            });
        }

        if (error) {
            return res.status(400).json({
                success: false,
                message: error
            });
        }

        if (
            await findDuplicateQuestion(
                db,
                "demo_questions",
                questionText,
                null,
                questionId
            )
        ) {
            return res.status(409).json({
                success: false,
                message: "A demo question with the same text already exists."
            });
        }

        const [result] = await db.query(
            `UPDATE demo_questions SET
                question_text = ?,
                correct_answer = ?
             WHERE id = ?`,
            [questionText, correctAnswer, questionId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Demo question not found."
            });
        }

        res.json({
            success: true,
            message: "Demo question updated successfully."
        });

    } catch (error) {
        console.error("Update Demo Question Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to update demo question."
        });
    }
});

// ==========================================
// DELETE DEMO QUESTION
// ==========================================
router.delete("/demo-questions/:id", adminAuth, async (req, res) => {

    try {
        const questionId = Number(req.params.id);

        if (!isPositiveInteger(questionId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid demo question ID."
            });
        }

        const [result] = await db.query(
            "DELETE FROM demo_questions WHERE id = ?",
            [questionId]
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
            message: "Unable to delete demo question."
        });
    }
});

module.exports = router;
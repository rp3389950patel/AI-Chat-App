
import express from "express";
import multer from "multer";
import Thread from "../models/Thread.js";

const router = express.Router();

const storage = multer.memoryStorage();

const upload = multer({
    storage,
    limits: {
        fileSize: 10 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp",
            "application/pdf"
        ];

        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error("Only JPG, PNG, WEBP and PDF files are allowed"));
        }
    }
});

router.post("/upload", upload.single("file"), async (req, res) => {
    try {
        const { message, threadId } = req.body;

        if (!req.file) {
            return res.status(400).json({
                error: "Please select a file"
            });
        }

        if (!threadId) {
            return res.status(400).json({
                error: "Thread ID is required"
            });
        }

        const userMessage = message?.trim() || "Please analyze this file.";

        const base64File = req.file.buffer.toString("base64");

        const response = await fetch(
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-goog-api-key": process.env.GEMINI_API_KEY
                },
                body: JSON.stringify({
                    contents: [{
                        parts: [
                            { text: userMessage },
                            {
                                inline_data: {
                                    mime_type: req.file.mimetype,
                                    data: base64File
                                }
                            }
                        ]
                    }]
                })
            }
        );

        const data = await response.json();

        if (!response.ok) {
            console.log("Gemini Error:", data);

            return res.status(response.status).json({
                error: data.error?.message || "Gemini file analysis failed"
            });
        }

        const assistantReply =
            data.candidates?.[0]?.content?.parts
                ?.map(part => part.text || "")
                .join("") || "No response from Gemini.";

        // Save conversation in MongoDB
        let thread = await Thread.findOne({ threadId });

        if (!thread) {
            thread = new Thread({
                threadId,
                title: userMessage,
                messages: []
            });
        }

        thread.messages.push({
            role: "user",
            content: userMessage
        });

        thread.messages.push({
            role: "assistant",
            content: assistantReply
        });

        thread.updatedAt = new Date();

        await thread.save();

        res.json({
            reply: assistantReply,
            fileName: req.file.originalname
        });

    } catch (err) {
        console.log("Upload Error:", err);

        res.status(500).json({
            error: "File upload or analysis failed"
        });
    }
});

export default router;

const express = require("express");
const router = express.Router();
const axios = require("axios");

// Service để giao tiếp với n8n
const n8nService = {
  async sendToChatbot(payload) {
    try {
      const response = await axios.post(process.env.N8N_WEBHOOK_URL, payload, {
        timeout: 30000,
      });
      return response.data;
    } catch (error) {
      console.error("n8n service error:", error);
      throw new Error("Chatbot service temporarily unavailable");
    }
  },
};

// Model cho conversation (thêm vào models/)
const mongoose = require("mongoose");
const conversationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  conversationId: { type: String, required: true, unique: true },
  messages: [
    {
      role: { type: String, enum: ["user", "assistant"], required: true },
      content: { type: String, required: true },
      timestamp: { type: Date, default: Date.now },
      metadata: { type: Object },
    },
  ],
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

const Conversation = mongoose.model("Conversation", conversationSchema);

// API gửi tin nhắn
router.post("/message", async (req, res) => {
  try {
    const { message, conversationId } = req.body;

    // Tạo conversation mới nếu chưa có
    let conversation = await Conversation.findOne({ conversationId });
    if (!conversation) {
      conversation = new Conversation({ conversationId, messages: [] });
    }

    // Thêm tin nhắn người dùng
    conversation.messages.push({
      role: "user",
      content: message,
      timestamp: new Date(),
    });

    // Gửi đến n8n
    const chatbotResponse = await n8nService.sendToChatbot({
      message,
      conversationId,
      timestamp: new Date().toISOString(),
    });

    // Thêm phản hồi chatbot
    conversation.messages.push({
      role: "assistant",
      content: chatbotResponse.message,
      timestamp: new Date(),
      metadata: { action: chatbotResponse.action },
    });

    await conversation.save();

    res.json({
      success: true,
      message: chatbotResponse.message,
      conversationId,
      action: chatbotResponse.action,
    });
  } catch (error) {
    console.error("Chatbot error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// API lấy lịch sử hội thoại
router.get("/conversation/:conversationId", async (req, res) => {
  try {
    const { conversationId } = req.params;
    const conversation = await Conversation.findOne({ conversationId });

    res.json({
      success: true,
      messages: conversation?.messages || [],
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;

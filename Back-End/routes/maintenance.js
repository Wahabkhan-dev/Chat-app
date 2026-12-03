const express = require('express');
const { authenticateToken } = require('../middleware/auth');
const { WIPE_OWNER_USER_ID, getWipeSummary, wipeChatAndStorage } = require('../services/chatWipeService');

const router = express.Router();

// Irreversible production wipe — restricted to one account, checked here on the server
// (hiding the button in the UI alone would not stop a direct API call).
const requireWipeOwner = (req, res, next) => {
  if (Number(req.user.id) !== WIPE_OWNER_USER_ID) {
    return res.status(403).json({ message: 'Not allowed.' });
  }
  next();
};

// GET /api/maintenance/chat-storage — counts of what a wipe would delete
router.get('/chat-storage', authenticateToken, requireWipeOwner, async (req, res) => {
  try {
    res.json(await getWipeSummary());
  } catch (err) {
    console.error('[maintenance] summary failed:', err);
    res.status(500).json({ message: 'Could not load storage summary.' });
  }
});

// POST /api/maintenance/chat-storage/wipe — body { confirm: "DELETE" }
router.post('/chat-storage/wipe', authenticateToken, requireWipeOwner, async (req, res) => {
  if (req.body?.confirm !== 'DELETE') {
    return res.status(400).json({ message: 'Type DELETE to confirm.' });
  }
  try {
    const result = await wipeChatAndStorage();
    console.log(`[maintenance] chat & storage wiped by user ${req.user.id}:`, JSON.stringify(result));
    res.json(result);
  } catch (err) {
    console.error('[maintenance] wipe failed:', err);
    res.status(500).json({ message: 'Wipe failed: ' + (err.message || 'server error') });
  }
});

module.exports = router;

const pool = require('../config/database');
const { r2 } = require('../config/r2');
const { ListObjectsV2Command, DeleteObjectsCommand } = require('@aws-sdk/client-s3');

// Only this account may see or run the chat & storage wipe.
const WIPE_OWNER_USER_ID = 50;

// Message content and chat/temp files only. Deliberately never touched: conversation_metadata
// (favourites, mute, block, hidden — and the DM sidebar rows), user-avatars/, group-avatars/,
// users, groups, notifications and file_metadata.
const R2_PREFIXES = ['chats/', 'uploads/', 'temp/'];

const BUCKET = () => process.env.R2_BUCKET_NAME;

async function listPrefix(prefix, onPage) {
  let token;
  do {
    const list = await r2.send(new ListObjectsV2Command({ Bucket: BUCKET(), Prefix: prefix, ContinuationToken: token }));
    await onPage(list.Contents || []);
    token = list.IsTruncated ? list.NextContinuationToken : undefined;
  } while (token);
}

async function countRows() {
  const [[row]] = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM messages) AS messages,
       (SELECT COUNT(*) FROM message_reactions) AS reactions,
       (SELECT COUNT(*) FROM message_deliveries) AS deliveries,
       (SELECT COUNT(*) FROM message_reads) AS reads_,
       (SELECT COUNT(*) FROM temp_files) AS tempFiles`
  );
  return {
    messages: Number(row.messages),
    reactions: Number(row.reactions),
    deliveries: Number(row.deliveries),
    reads: Number(row.reads_),
    tempFiles: Number(row.tempFiles),
  };
}

/** What a wipe would delete right now. */
async function getWipeSummary() {
  const rows = await countRows();
  const storage = {};
  for (const prefix of R2_PREFIXES) {
    const totals = { files: 0, bytes: 0 };
    await listPrefix(prefix, async (objects) => {
      totals.files += objects.length;
      totals.bytes += objects.reduce((sum, o) => sum + (o.Size || 0), 0);
    });
    storage[prefix] = totals;
  }
  return { rows, storage };
}

/** Delete all messages (cascades reactions/deliveries/reads), temp-file rows, and R2 chat/temp files. */
async function wipeChatAndStorage() {
  const conn = await pool.getConnection();
  const rows = {};
  try {
    await conn.beginTransaction();
    const [msg] = await conn.query('DELETE FROM messages');
    rows.messages = msg.affectedRows;
    // The FKs cascade these; clear any orphans left from before the FKs existed.
    await conn.query('DELETE FROM message_reactions');
    await conn.query('DELETE FROM message_deliveries');
    await conn.query('DELETE FROM message_reads');
    const [temp] = await conn.query('DELETE FROM temp_files');
    rows.tempFiles = temp.affectedRows;
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  const storage = {};
  const errors = [];
  for (const prefix of R2_PREFIXES) {
    let deleted = 0;
    await listPrefix(prefix, async (objects) => {
      if (objects.length === 0) return;
      const res = await r2.send(new DeleteObjectsCommand({
        Bucket: BUCKET(),
        Delete: { Objects: objects.map((o) => ({ Key: o.Key })), Quiet: true },
      }));
      deleted += objects.length - (res.Errors?.length || 0);
      if (res.Errors?.length) errors.push(...res.Errors.map((e) => `${e.Key}: ${e.Message}`));
    });
    storage[prefix] = deleted;
  }

  return { rows, storage, errors };
}

module.exports = { WIPE_OWNER_USER_ID, getWipeSummary, wipeChatAndStorage };

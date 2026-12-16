const { randomUUID } = require('node:crypto');
const { createClientWithToken } = require('../config/supabaseClient');

/**
 * Upload a file to Supabase Storage
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
const uploadFile = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const userId = req.user.id;
    const file = req.file;
    const safeName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_').slice(-160) || 'attachment';
    const fileName = Date.now() + '_' + randomUUID() + '_' + safeName;
    const filePath = userId + '/' + fileName;
    const userClient = req.supabase || createClientWithToken(req.headers.authorization?.split(' ')[1]);

    const { data, error } = await userClient
      .storage
      .from('Attachments') // Ensure this bucket exists in Supabase
      .upload(filePath, file.buffer, {
        contentType: file.mimetype,
        upsert: false
      });

    if (error) {
      console.error('Supabase Storage Error:', error);
      return res.status(500).json({ error: 'Failed to upload file to storage' });
    }

    res.status(201).json({
      message: 'File uploaded successfully',
      file: {
        name: file.originalname,
        path: data.path, // Supabase path
        fullPath: data.fullPath,
        url: '/api/upload/attachments/' + encodeURIComponent(userId) + '/' + fileName,
        size: file.size,
        mimetype: file.mimetype
      }
    });

  } catch (err) {
    console.error('Upload Controller Error:', err);
    res.status(500).json({ error: 'Internal server error during upload' });
  }
};

// Attachments are owner-scoped, independently of bucket visibility and RLS.
const downloadAttachment = async (req, res) => {
  const { owner, fileName } = req.params;
  res.set('Cache-Control', 'private, no-store');
  if (owner !== req.user.id || !/^[0-9]+_[a-zA-Z0-9._-]{1,230}$/.test(fileName)) {
    return res.status(404).json({ error: 'Attachment not found' });
  }

  try {
    const { data, error } = await req.supabase.storage.from('Attachments').download(owner + '/' + fileName);
    if (error || !data) return res.status(404).json({ error: 'Attachment not found' });
    if (data.size > 10 * 1024 * 1024) {
      return res.status(413).json({ error: 'Attachment exceeds the size limit' });
    }
    const safePreviewTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'video/mp4', 'audio/mpeg']);
    const type = safePreviewTypes.has(data.type) ? data.type : 'application/octet-stream';
    return res.set({
      'Content-Type': type,
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'attachment'
    }).send(Buffer.from(await data.arrayBuffer()));
  } catch {
    return res.status(500).json({ error: 'Unable to read attachment' });
  }
};

module.exports = { uploadFile, downloadAttachment };

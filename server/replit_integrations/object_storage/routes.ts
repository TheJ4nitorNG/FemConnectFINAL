import type { Express, Request, Response, NextFunction } from "express";
import { randomUUID } from "crypto";

function isAuthenticated(req: Request, res: Response, next: NextFunction) {
  if (req.isAuthenticated()) return next();
  res.sendStatus(401);
}

export function registerObjectStorageRoutes(app: Express): void {
  
  // 1. Give the frontend a URL to upload to
  app.post("/api/uploads/request-url", isAuthenticated, async (req, res) => {
    try {
      const { name, size, contentType } = req.body;
      if (!name) return res.status(400).json({ error: "Missing required field: name" });

      if (contentType && !String(contentType).startsWith("image/")) {
        return res.status(400).json({ error: "Only image uploads are allowed" });
      }
      if (size && Number(size) > 10 * 1024 * 1024) {
        return res.status(400).json({ error: "File size must be 10MB or less" });
      }

      const rawExt = String(name).split('.').pop()?.toLowerCase() || 'png';
      const allowedExts = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'heic', 'heif']);
      const ext = allowedExts.has(rawExt) ? rawExt : 'png';
      const filename = `${randomUUID()}.${ext}`;

      res.json({
        // Trick the frontend into sending the file to our custom Relay endpoint below!
        uploadURL: `/api/uploads/relay/${filename}`,
        objectPath: `/objects/${filename}`,
        metadata: req.body,
      });
    } catch (error) {
      console.error("Error generating upload URL:", error);
      res.status(500).json({ error: "Failed to generate upload URL" });
    }
  });

  // 2. The Relay: Catch the file and push it to Supabase
  app.put("/api/uploads/relay/:filename", isAuthenticated, async (req, res) => {
    try {
      const supabaseUrl = process.env.SUPABASE_URL;
      const supabaseKey =
        process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

      if (!supabaseUrl || !supabaseKey) {
        console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY/SUPABASE_SECRET_KEY env variables!");
        return res.status(500).json({ error: "Server storage configuration is missing." });
      }

      const contentType = req.headers['content-type'] || 'application/octet-stream';
      if (!contentType.startsWith('image/') && contentType !== 'application/octet-stream') {
        return res.status(400).json({ error: "Only image files are allowed" });
      }

      const MAX_BYTES = 10 * 1024 * 1024;
      // Read the raw binary file from the frontend
      const chunks: Buffer[] = [];
      let totalBytes = 0;
      for await (const chunk of req) {
        const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
        totalBytes += buf.length;
        if (totalBytes > MAX_BYTES) {
          return res.status(413).json({ error: "Image must be 10MB or less" });
        }
        chunks.push(buf);
      }
      const buffer = Buffer.concat(chunks);

      const filename = req.params.filename.replace(/[^a-zA-Z0-9._-]/g, "");
      if (!filename) {
        return res.status(400).json({ error: "Invalid filename" });
      }
      const url = `${supabaseUrl}/storage/v1/object/profile-pictures/${filename}`;

      // Push it to Supabase! (Include both apikey and Authorization so both sb_secret_ and legacy service_role keys work)
      const uploadRes = await fetch(url, {
        method: 'POST',
        headers: {
          'apikey': supabaseKey,
          'Authorization': `Bearer ${supabaseKey}`,
          'Content-Type': contentType,
        },
        body: buffer
      });

      if (!uploadRes.ok) {
        const errText = await uploadRes.text();
        console.error("Supabase upload failed:", errText);
        return res.status(500).json({ error: "Failed to save file to Supabase" });
      }

      res.sendStatus(200);
    } catch (error) {
      console.error("Error uploading relay file:", error);
      res.status(500).json({ error: "Failed to process file upload" });
    }
  });

  // 3. Serve the images by redirecting to the public Supabase URL
  app.get("/objects/:filename(*)", async (req, res) => {
    const supabaseUrl = process.env.SUPABASE_URL;
    if (!supabaseUrl) return res.status(500).send("Storage not configured");
    
    // Redirect the user's browser directly to the public Supabase bucket
    const filename = req.params.filename;
    res.redirect(`${supabaseUrl}/storage/v1/object/public/profile-pictures/${filename}`);
  });
}
